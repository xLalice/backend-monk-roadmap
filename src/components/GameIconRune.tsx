import React from 'react';
import { getGameIconBody } from '../engine/iconRegistry';

interface GameIconRuneProps {
  icon: string;
  size?: number;
  color?: string;
  className?: string;
  glowColor?: string;
}

export const GameIconRune: React.FC<GameIconRuneProps> = ({
  icon,
  size = 28,
  color = 'currentColor',
  className = '',
  glowColor,
}) => {
  const rawBody = getGameIconBody(icon);
  // Strip hard-coded fill="#..." inside game-icons body so currentColor / metallic tint takes full control
  const tintedBody = rawBody.replace(/fill="[^"]*"/g, `fill="${color}"`);

  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      style={
        glowColor
          ? { filter: `drop-shadow(0 0 6px ${glowColor})`, flexShrink: 0 }
          : { flexShrink: 0 }
      }
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: tintedBody }}
    />
  );
};
