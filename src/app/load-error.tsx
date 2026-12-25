"use client";

import { catchError, type ErrorInfo } from "next/error";

export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="mt-8">
      <p className="text-lg">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 cursor-pointer rounded-md bg-cloth px-5 py-2.5 font-medium text-white hover:bg-ink"
      >
        Retry
      </button>
    </div>
  );
}

// Shows the message and Retry in place of children that failed to load.
export const LoadErrorBoundary = catchError(
  ({ message }: { message: string }, { retry }: ErrorInfo) => (
    <LoadError message={message} onRetry={() => retry()} />
  ),
);
