type StudioLocation = {
  key: string;
  pathname: string;
  search: string;
  hash: string;
  state: unknown;
};

export function planStudioNavigation(location: StudioLocation, {
  ready, openerAvailable, alreadyOpen, handledKey,
}: {
  ready: boolean;
  openerAvailable: boolean;
  alreadyOpen: boolean;
  handledKey: string | null;
}) {
  if (location.pathname !== "/profile" || !ready || handledKey === location.key ||
      (!alreadyOpen && !openerAvailable)) return;
  const params = new URLSearchParams(location.search);
  const values = params.getAll("studio");
  if (values.length !== 1 || values[0] !== "1") return;
  params.delete("studio");
  const search = params.toString();
  return {
    open: !alreadyOpen,
    to: { pathname: location.pathname, search: search ? `?${search}` : "", hash: location.hash },
    options: { replace: true, state: location.state, preventScrollReset: true },
  };
}
