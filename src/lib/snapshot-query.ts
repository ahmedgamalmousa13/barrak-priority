import { queryOptions } from "@tanstack/react-query";
import { getSnapshot } from "./sheets.functions";

export const snapshotQuery = queryOptions({
  queryKey: ["snapshot"],
  queryFn: () => getSnapshot(),
  staleTime: 60_000,
});
