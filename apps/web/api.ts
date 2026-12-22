import { QueryClient, useQuery } from "@tanstack/react-query";
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
export type Data = Record<string, any>;
export const money = (n: number) =>
  (n / 100).toFixed(2).replace(".", ",") + " BYN";
let csrf = "";
export async function api(
  path: string,
  method = "GET",
  body?: Data,
  key?: string,
) {
  const file = body instanceof FormData;
  const res = await fetch("/api/v1/" + path, {
    method,
    headers: {
      ...(file ? {} : { "content-type": "application/json" }),
      ...(key ? { "Idempotency-Key": key } : {}),
      "x-csrf-token": csrf,
    },
    body: file ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Object.assign(Error(data.message || "Нет соединения с сервером"), {
      status: res.status,
    });
  if (data.csrf) csrf = data.csrf;
  return data;
}
export function useData(path: string, poll = false) {
  return useQuery({
    queryKey: [path],
    queryFn: () => api(path),
    enabled: !!path,
    refetchInterval: (query) =>
      poll &&
      !["COMPLETED", "CANCELLED"].includes((query.state.data as Data)?.status)
        ? 10000
        : false,
  });
}
