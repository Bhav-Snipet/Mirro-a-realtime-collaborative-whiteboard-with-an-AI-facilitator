import { BoardObject, CameraState, CanvasTheme } from '@/types';
import { computeBounds } from './export';

interface MinimapProps {
  objects: BoardObject[];
  camera: CameraState;
  viewportW: number;
  viewportH: number;
  theme: CanvasTheme;
  onJump: (worldX: number, worldY: number) => void;
}

/**
 * Floating bird's-eye minimap radar for effortless spatial navigation on 2,000+ object boards.
 */
export function Minimap({ objects, camera, viewportW, viewportH, theme, onJump }: MinimapProps) {
  const mapW = 156;
  const mapH = 104;
  if (objects.length === 0) return null;

  const bounds = computeBounds(objects, 120);
  const scale = Math.min((mapW - 12) / bounds.width, (mapH - 12) / bounds.height);
  const ox = (mapW - bounds.width * scale) / 2;
  const oy = (mapH - bounds.height * scale) / 2;

  const toMapX = (wx: number) => ox + (wx - bounds.minX) * scale;
  const toMapY = (wy: number) => oy + (wy - bounds.minY) * scale;

  const vx = toMapX(-camera.x / camera.zoom);
  const vy = toMapY(-camera.y / camera.zoom);
  const vw = Math.max(8, (viewportW / camera.zoom) * scale);
  const vh = Math.max(8, (viewportH / camera.zoom) * scale);

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const wx = bounds.minX + (mx - ox) / scale;
    const wy = bounds.minY + (my - oy) / scale;
    onJump(wx, wy);
  };

  return (
    <div className="glass-panel absolute bottom-3 right-3 z-20 hidden overflow-hidden rounded-xl p-1 sm:block" title="Click minimap to jump">
      <svg
        width={mapW}
        height={mapH}
        onClick={handleClick}
        className="cursor-pointer rounded-lg"
        style={{ background: theme === 'paper' ? '#EFECE6' : '#050811' }}
      >
        {objects.slice(0, 600).map((o) => (
          <rect
            key={o.id}
            x={toMapX(o.x)}
            y={toMapY(o.y)}
            width={Math.max(2, (o.w || 20) * scale)}
            height={Math.max(2, (o.h || 20) * scale)}
            rx={1}
            fill={o.type === 'frame' ? 'rgba(99,102,241,0.35)' : (o.color && o.color !== 'transparent' ? o.color : '#818CF8')}
            opacity={o.type === 'frame' ? 0.55 : 0.85}
          />
        ))}
        <rect
          x={vx}
          y={vy}
          width={vw}
          height={vh}
          fill="rgba(99,102,241,0.16)"
          stroke="#818CF8"
          strokeWidth={1.5}
          rx={2}
        />
      </svg>
    </div>
  );
}

