"""Build the orange Mixamo character GLB from externally supplied FBX files."""

import argparse
import bpy
import pathlib
import sys


CLIPS = {
    "idle": "Happy Idle.fbx",
    "wave": "Waving.fbx",
    "walk": "Walking.fbx",
    "sit": "Sitting Idle.fbx",
    "sleep": "Sleeping Idle.fbx",
    "drink": "Drinking.fbx",
    "eat": "Eating.fbx",
    "clap": "Clapping.fbx",
    "dance": "Silly Dancing.fbx",
    "jump": "Excited.fbx",
    "standToSit": "Stand To Sit.fbx",
    "sitToStand": "Sit To Stand.fbx",
}
EXPECTED_BONES = {
    "mixamorig:Hips",
    "mixamorig:Spine",
    "mixamorig:Head",
    "mixamorig:LeftArm",
    "mixamorig:RightArm",
}


def arguments():
    command = argparse.ArgumentParser()
    command.add_argument("source", type=pathlib.Path)
    command.add_argument("output", type=pathlib.Path)
    return command.parse_args(sys.argv[sys.argv.index("--") + 1 :])


def remove_objects(objects, keep):
    for obj in objects:
        if obj != keep:
            bpy.data.objects.remove(obj, do_unlink=True)


def main():
    args = arguments()
    source = args.source.resolve()
    output = args.output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    base_file = source / CLIPS["idle"]
    if not base_file.is_file():
        raise FileNotFoundError(base_file)
    bpy.ops.import_scene.fbx(filepath=str(base_file), use_anim=True)
    base_rigs = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
    meshes = [
        obj
        for obj in bpy.context.scene.objects
        if obj.type == "MESH" and any(mod.type == "ARMATURE" for mod in obj.modifiers)
    ]
    if len(base_rigs) != 1 or not meshes:
        raise RuntimeError("The idle FBX must contain one armature and a skinned character mesh")
    rig = base_rigs[0]
    rig.name = "OrangeBuddyRig"
    rig.data.name = "OrangeBuddySkeleton"
    bones = {bone.name for bone in rig.data.bones}
    if not EXPECTED_BONES.issubset(bones):
        raise RuntimeError("The orange buddy rig is missing expected Mixamo bones")
    actions = list(bpy.data.actions)
    if not actions:
        raise RuntimeError("No idle animation was found in the base FBX")
    idle_action = actions[-1]
    idle_action.name = "idle"
    idle_action.use_fake_user = True
    idle_track = rig.animation_data_create().nla_tracks.new()
    idle_track.name = "idle"
    idle_strip = idle_track.strips.new("idle", 1, idle_action)
    idle_strip.action_slot = idle_action.slots[0]
    idle_strip.action_frame_start = idle_action.frame_range[0]
    idle_strip.action_frame_end = idle_action.frame_range[1]
    idle_strip.blend_type = "REPLACE"
    clip_actions = {"idle": idle_action}

    for clip_name, filename in CLIPS.items():
        if clip_name == "idle":
            continue
        filepath = source / filename
        if not filepath.is_file():
            if clip_name == "sitToStand":
                print("Optional animation missing; skipping:", filename)
                continue
            raise FileNotFoundError(filepath)

        objects_before = set(bpy.data.objects)
        actions_before = set(bpy.data.actions)
        bpy.ops.import_scene.fbx(filepath=str(filepath), use_anim=True)
        imported_objects = set(bpy.data.objects) - objects_before
        new_actions = set(bpy.data.actions) - actions_before
        if len(new_actions) != 1:
            raise RuntimeError(f"Expected one action in {filename}; found {len(new_actions)}")
        action = next(iter(new_actions))
        action.name = clip_name
        action.use_fake_user = True
        if not action.layers or not any(strip.channelbags for layer in action.layers for strip in layer.strips):
            raise RuntimeError(f"Animation has no keyed channels: {filename}")
        identifiers = {slot.identifier for slot in action.slots}
        if not identifiers:
            raise RuntimeError(f"Animation has no target slot: {filename}")

        track = rig.animation_data_create().nla_tracks.new()
        track.name = clip_name
        strip = track.strips.new(clip_name, 1, action)
        strip.action_slot = action.slots[0]
        strip.action_frame_start = action.frame_range[0]
        strip.action_frame_end = action.frame_range[1]
        strip.blend_type = "REPLACE"
        clip_actions[clip_name] = action
        remove_objects(imported_objects, None)
        print(f"Added {clip_name}: {len(next(iter(action.layers)).strips[0].channelbags[0].fcurves)} keyed channels")

    bpy.context.scene.render.fps = 30
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 61
    for track in rig.animation_data.nla_tracks:
        track.mute = False
        track.select = False
    rig.animation_data.use_nla = True

    extras = [
        obj
        for obj in bpy.context.scene.objects
        if obj != rig and obj not in meshes
    ]
    remove_objects(extras, None)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    for mesh in meshes:
        mesh.select_set(True)
    result = bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format="GLB",
        export_animations=True,
        export_nla_strips=True,
        export_animation_mode="NLA_TRACKS",
        export_skins=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_apply=False,
        use_selection=True,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"Blender GLB export failed: {result}")
    print("Exported", output, "bytes", output.stat().st_size)
    print("Animation tracks", sorted(track.name for track in rig.animation_data.nla_tracks))


if __name__ == "__main__":
    main()