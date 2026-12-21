import type { ReactNode } from "react";

type Props = {
  title: string;
  children?: ReactNode;
};

export function EmptyState({ title, children }: Props) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-5 py-10 text-center">
      <h1 className="text-lg font-bold">{title}</h1>
      {children ? <div className="mt-2 text-muted">{children}</div> : null}
    </div>
  );
}
