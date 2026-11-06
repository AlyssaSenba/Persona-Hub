import type { ReactNode } from 'react';
import { isTauriRuntime, openExternal } from './shared';

/**
 * 浏览器版 target=_blank 正常；Tauri 里 target=_blank 不会拉起系统浏览器，
 * 所以点的时候改走 Rust 的 open_external 命令。
 */
export function ExternalLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        if (!isTauriRuntime()) return;
        event.preventDefault();
        openExternal(href);
      }}
    >
      {children}
    </a>
  );
}
