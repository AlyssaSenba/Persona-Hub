import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import petIcon from './assets/pet.webp';

export default function Pet() {
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);

  function openMain(): void {
    void invoke('show_main').catch(() => undefined);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    start.current = { x: event.screenX, y: event.screenY };
    dragged.current = false;
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    if (!start.current || dragged.current) return;
    const dx = event.screenX - start.current.x;
    const dy = event.screenY - start.current.y;
    if (Math.hypot(dx, dy) > 6) {
      dragged.current = true;
      void getCurrentWindow().startDragging();
    }
  }

  function onPointerUp(): void {
    if (start.current && !dragged.current) openMain();
    start.current = null;
  }

  return (
    <div
      className="pet-shell"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      title="点我聊天，拖动可以换位置"
    >
      <img className="pet-image" src={petIcon} alt="" draggable={false} />
    </div>
  );
}
