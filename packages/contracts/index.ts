export type RequestData = {
  method: string;
  path: string;
  body: Record<string, any>;
  query: Record<string, string>;
  traceId: string;
  user?: { id: string; role: string };
  key?: string;
  token?: string;
};
export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "HTTP_" + status,
  ) {
    super(message);
  }
}
export function check(
  value: unknown,
  status = 400,
  message = "Проверьте данные",
): asserts value {
  if (!value) throw new Failure(status, message);
}
export const steps = (type: string) => [
  "NEW",
  "CONFIRMED",
  "PREPARING",
  type === "DELIVERY" ? "OUT_FOR_DELIVERY" : "READY_FOR_PICKUP",
  "COMPLETED",
];
export function next(type: string, status: string) {
  const i = steps(type).indexOf(status);
  return i < 0 || i === 4
    ? []
    : [steps(type)[i + 1], ...(i < 2 ? ["CANCELLED"] : [])];
}
