import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Share2, Sprout } from "lucide-react";
import type { FoodStory, FoodStoryPeriod } from "@poshan/shared";
import { Button, Card } from "../../components/ui.tsx";
import { api } from "../../lib/api.ts";

function drawStoryCard(story: FoodStory): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("Could not prepare the story image."));
  context.fillStyle = "#B8480B";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#C95A1A";
  context.beginPath();
  context.arc(1030, 210, 210, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#A33F09";
  context.beginPath();
  context.arc(70, 1240, 180, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#FFF7E8";
  context.font = "700 42px Mukta, sans-serif";
  context.fillText("POSHAN · FOOD STORY", 72, 100);
  context.fillStyle = "#FFE4BC";
  context.font = "700 34px Mukta, sans-serif";
  context.fillText(story.periodLabel.toUpperCase(), 72, 178);
  context.fillStyle = "#FFF7E8";
  context.font = "800 160px 'Baloo 2', sans-serif";
  context.fillText(String(story.differentFoods), 72, 365);
  context.font = "700 52px 'Baloo 2', sans-serif";
  context.fillText("different foods on your plate", 72, 430);

  const tiles = [
    ["Top protein", story.topProteinFood ?? "A varied plate"],
    ["Longest streak", `${story.longestStreakDays} days`],
    ["Favourite meal", story.favouriteMeal ?? "A new favourite awaits"],
    ["Khel wins", String(story.khelWins)],
  ];
  tiles.forEach(([label, value], index) => {
    const x = 72 + (index % 2) * 486;
    const y = 505 + Math.floor(index / 2) * 202;
    context!.fillStyle = "#FFF7E8";
    context!.beginPath();
    context!.roundRect(x, y, 446, 166, 32);
    context!.fill();
    context!.fillStyle = "#6B5A48";
    context!.font = "600 30px Mukta, sans-serif";
    context!.fillText(label, x + 28, y + 54);
    context!.fillStyle = "#2A1B0D";
    context!.font = "800 46px 'Baloo 2', sans-serif";
    context!.fillText(value.slice(0, 22), x + 28, y + 116);
  });
  context.fillStyle = "#2A1B0D";
  context.beginPath();
  context.roundRect(72, 950, 936, 210, 34);
  context.fill();
  context.fillStyle = "#FFF7E8";
  context.font = "700 44px 'Baloo 2', sans-serif";
  context.fillText(`${story.buddyName} grew with you`, 112, 1035);
  context.font = "500 34px Mukta, sans-serif";
  context.fillText(story.buddyStageName, 112, 1092);
  context.fillStyle = "#FFE4BC";
  context.font = "500 28px Mukta, sans-serif";
  context.fillText("A little consistency adds up.", 72, 1250);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not create the story image.")), "image/png");
  });
}

export function FoodStoryPage({ period }: { period: FoodStoryPeriod }) {
  const [story, setStory] = useState<FoodStory | null>(null);
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    let active = true;
    api.getFoodStory(period).then((data) => {
      if (active) setStory(data);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load your Food Story.");
    });
    return () => { active = false; };
  }, [period]);

  async function shareStory() {
    if (!story) return;
    setSharing(true);
    setError("");
    try {
      const blob = await drawStoryCard(story);
      const file = new File([blob], `poshan-${period}-food-story.png`, { type: "image/png" });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `My ${period} Food Story` });
          return;
        } catch (reason) {
          if (reason instanceof DOMException && reason.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not share this story.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#B8480B] px-5 pb-8 pt-5 text-[#FFF7E8]">
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 top-28 size-60 rounded-full bg-[#C95A1A]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -left-20 size-56 rounded-full bg-[#A33F09]" />
      <div className="relative mx-auto flex min-h-[calc(100svh-52px)] max-w-lg flex-col gap-5">
        <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((item) => <span key={item} className={`h-1 rounded-full ${item < 2 ? "bg-[#FFF7E8]" : "bg-[#E08A55]"}`} />)}
        </div>
        <header className="flex items-center justify-between">
          <span className="font-heading text-lg font-bold">Poshan</span>
          <Link to="/" aria-label="Close story" className="flex size-11 items-center justify-center rounded-full bg-[#A33F09] text-white"><ArrowLeft size={21} /></Link>
        </header>
        {!story ? <p role="status">{error || "Gathering your story…"}</p> : <>
          <div className="flex gap-2">
            <Link to="/story/week" aria-current={period === "week" ? "page" : undefined} className={`rounded-full px-4 py-2 text-sm font-bold ${period === "week" ? "bg-white text-ink" : "bg-[#A33F09] text-white"}`}>Week</Link>
            <Link to="/story/month" aria-current={period === "month" ? "page" : undefined} className={`rounded-full px-4 py-2 text-sm font-bold ${period === "month" ? "bg-white text-ink" : "bg-[#A33F09] text-white"}`}>Month</Link>
          </div>
          <section className="space-y-1">
            <p className="text-sm font-bold uppercase text-[#FFE4BC]">Your {period} Food Story · {story.periodLabel}</p>
            <p data-testid="food-story-different-foods" className="font-heading text-7xl font-extrabold leading-none">{story.differentFoods}</p>
            <h1 className="font-heading text-3xl font-bold">different foods on your plate</h1>
          </section>
          <section className="grid grid-cols-2 gap-3" aria-label="Story highlights">
            <Card><p className="text-sm font-semibold text-muted">Top protein</p><p className="font-heading text-xl font-extrabold">{story.topProteinFood ?? "A varied plate"}</p></Card>
            <Card><p className="text-sm font-semibold text-muted">Longest streak</p><p className="font-heading text-xl font-extrabold">{story.longestStreakDays} days</p></Card>
            <Card><p className="text-sm font-semibold text-muted">Favourite meal</p><p className="font-heading text-xl font-extrabold">{story.favouriteMeal ?? "A new favourite awaits"}</p></Card>
            <Card><p className="text-sm font-semibold text-muted">Khel wins</p><p className="font-heading text-xl font-extrabold">{story.khelWins}</p></Card>
          </section>
          <section className="mt-auto flex items-center gap-4 rounded-[22px] bg-ink p-4">
            <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-mango text-ink"><Sprout size={29} /></span>
            <p className="font-heading text-lg font-bold">{story.buddyName} grew with you · {story.buddyStageName}</p>
          </section>
          <Button className="min-h-14 bg-[#FFF7E8]! text-ink!" disabled={sharing} onClick={() => void shareStory()}><Share2 size={19} /> {sharing ? "Preparing…" : "Share my story"}</Button>
        </>}
        {error && <p role="alert" className="relative text-sm">{error}</p>}
      </div>
    </main>
  );
}
