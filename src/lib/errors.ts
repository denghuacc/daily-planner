/** Reports an IPC or listener failure without changing the rendered UI. */
export function logError(error: unknown): void {
  console.error(error);
}

export function toMessage(error: unknown): string {
  if (typeof error === "string" && error.trim().length > 0) {
    return error;
  }
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return "操作失败，请稍后重试";
}
