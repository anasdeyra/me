// Keystatic has no image crop. `heroImage` is the stock image field plus a hand-off of its bytes to `heroCrop`,
// a pan/zoom editor with a live preview of the project frame. The original file is never touched: the crop is
// three numbers, applied on the site as object-position + scale (see ProjectVisual.astro).
import { useEffect, useMemo, useRef, useState } from 'react';
import { fields } from '@keystatic/core';

export type HeroCrop = { x: number; y: number; zoom: number };
export const DEFAULT_CROP: HeroCrop = { x: 50, y: 0, zoom: 1 };

type Bytes = { data: Uint8Array; extension: string } | null;

// Both fields live in the same editor page, so a module-level store is enough to pass the image across.
let current: Bytes = null;
const listeners = new Set<() => void>();
const setCurrent = (v: Bytes) => {
  current = v;
  listeners.forEach((l) => l());
};

export function heroImageField(label: string) {
  const base = fields.image({ label, description: 'Crop it in the field below.' });
  const BaseInput = base.Input;
  return {
    ...base,
    Input(props: Parameters<typeof base.Input>[0]) {
      useEffect(() => {
        setCurrent(props.value);
        return () => setCurrent(null);
      }, [props.value]);
      return <BaseInput {...props} />;
    },
  };
}

// Mirrors the 1280px hero frame: 16:10 minus the 28px browser bar.
const FRAME = { w: 1280, h: 800 - 28 };
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round = (v: number) => Math.round(v * 10) / 10;

function CropInput({ value, onChange }: { value: HeroCrop; onChange: (v: HeroCrop) => void }) {
  const [bytes, setBytes] = useState<Bytes>(current);
  useEffect(() => {
    const sync = () => setBytes(current);
    listeners.add(sync);
    sync();
    return () => void listeners.delete(sync);
  }, []);
  const url = useMemo(
    () =>
      bytes
        ? URL.createObjectURL(
            new Blob([bytes.data as BlobPart], {
              type: bytes.extension === 'svg' ? 'image/svg+xml' : undefined,
            }),
          )
        : null,
    [bytes],
  );
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const frame = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ px: number; py: number; v: HeroCrop } | null>(null);

  if (!url) return <p>Choose a hero image above to crop it.</p>;

  const pos = `${value.x}% ${value.y}%`;
  // Pixels of the scaled image that spill past the frame, per axis (0 = nothing to pan).
  const spill = () => {
    const box = frame.current;
    if (!box || !natural) return { x: 0, y: 0 };
    const cover = Math.max(box.clientWidth / natural.w, box.clientHeight / natural.h);
    return {
      x: natural.w * cover * value.zoom - box.clientWidth,
      y: natural.h * cover * value.zoom - box.clientHeight,
    };
  };

  return (
    <div style={{ display: 'grid', gap: 12, maxWidth: 640 }}>
      <strong>Hero crop</strong>
      <div
        ref={frame}
        style={{
          aspectRatio: `${FRAME.w} / ${FRAME.h}`,
          overflow: 'hidden',
          position: 'relative',
          cursor: 'grab',
          border: '1px solid #8884',
          borderRadius: 8,
          touchAction: 'none',
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { px: e.clientX, py: e.clientY, v: value };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const s = spill();
          onChange({
            ...d.v,
            x: s.x > 0 ? round(clamp(d.v.x - ((e.clientX - d.px) / s.x) * 100, 0, 100)) : d.v.x,
            y: s.y > 0 ? round(clamp(d.v.y - ((e.clientY - d.py) / s.y) * 100, 0, 100)) : d.v.y,
          });
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <img
          src={url}
          alt=""
          draggable={false}
          onLoad={(e) =>
            setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
          }
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: pos,
            transform: `scale(${value.zoom})`,
            transformOrigin: pos,
            pointerEvents: 'none',
          }}
        />
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        Zoom
        <input
          type="range"
          min={1}
          max={3}
          step={0.05}
          value={value.zoom}
          onChange={(e) => onChange({ ...value, zoom: Number(e.target.value) })}
          style={{ flex: 1 }}
        />
        {value.zoom.toFixed(2)}x
      </label>
      <div>
        <button type="button" onClick={() => onChange(DEFAULT_CROP)}>
          Reset
        </button>{' '}
        Drag the image to reposition. Preview is the 1280px hero frame; cards crop the same way.
      </div>
    </div>
  );
}

const num = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback);
const parse = (v: unknown): HeroCrop => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    x: clamp(num(o.x, DEFAULT_CROP.x), 0, 100),
    y: clamp(num(o.y, DEFAULT_CROP.y), 0, 100),
    zoom: clamp(num(o.zoom, DEFAULT_CROP.zoom), 1, 3),
  };
};

export function heroCropField() {
  return {
    kind: 'form' as const,
    label: 'Hero crop',
    Input: CropInput,
    defaultValue: () => DEFAULT_CROP,
    parse,
    validate: (v: HeroCrop) => v,
    serialize: (v: HeroCrop) => ({ value: { x: v.x, y: v.y, zoom: v.zoom } }),
    reader: { parse },
  };
}
