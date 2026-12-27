const SIDES = [
  ["truoc", "Mặt trước"],
  ["sau", "Mặt sau"],
] as const;

export function PaperPhotos({ base, version = 1, hasFront, hasBack, name }: { base: string; version?: number; hasFront: boolean; hasBack: boolean; name: string }) {
  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2">
      {SIDES.map(([side, label]) => {
        if (!(side === "truoc" ? hasFront : hasBack)) return null;
        const src = `${base}/${side}?v=${version}`;
        return (
          <a key={side} href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border">
            {/* Ảnh riêng tư, không đi qua bộ tối ưu ảnh của Next để khỏi bị lưu lại. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`${label} giấy tờ của ${name}`} loading="lazy" className="max-h-72 w-full object-contain" />
          </a>
        );
      })}
    </div>
  );
}
