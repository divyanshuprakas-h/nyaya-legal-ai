import React, { useEffect, useRef } from 'react';
import { VoiceState } from '../types';

interface VoiceOrbProps {
  state: VoiceState;
  audioLevel: number;
  speechEnergy: number;
  onClick?: () => void;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  state,
  audioLevel,
  speechEnergy,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothEnergyRef = useRef(0.05);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dpr = window.devicePixelRatio || 1;
    const logicalSize = 340;
    canvas.width = logicalSize * dpr;
    canvas.height = logicalSize * dpr;
    ctx.scale(dpr, dpr);

    let animId: number;
    let time = 0;

    const drawOrbFrame = (reducedMotion: boolean) => {
      const width = logicalSize;
      const height = logicalSize;
      const centerX = width / 2;
      const centerY = height / 2;

      ctx.clearRect(0, 0, width, height);

      let targetEnergy = 0.05;
      if (state === 'listening') {
        targetEnergy = 0.15 + audioLevel * 0.65;
      } else if (state === 'speaking') {
        targetEnergy = 0.2 + speechEnergy * 0.6;
      } else if (state === 'thinking') {
        targetEnergy = 0.24 + (reducedMotion ? 0 : 0.14 * Math.sin(time * 3));
      } else {
        targetEnergy = 0.06 + (reducedMotion ? 0 : 0.03 * Math.sin(time * 1.4));
      }

      smoothEnergyRef.current += (targetEnergy - smoothEnergyRef.current) * (reducedMotion ? 0.5 : 0.14);
      const energy = smoothEnergyRef.current;
      const baseRadius = 100 + energy * 24;

      const outerGlow = ctx.createRadialGradient(
        centerX,
        centerY,
        baseRadius * 0.35,
        centerX,
        centerY,
        baseRadius * 1.55
      );

      if (state === 'listening') {
        outerGlow.addColorStop(0, 'rgba(56, 189, 248, 0.42)');
        outerGlow.addColorStop(0.5, 'rgba(37, 99, 235, 0.18)');
        outerGlow.addColorStop(1, 'rgba(37, 99, 235, 0)');
      } else if (state === 'speaking') {
        outerGlow.addColorStop(0, 'rgba(96, 165, 250, 0.45)');
        outerGlow.addColorStop(0.5, 'rgba(129, 140, 248, 0.2)');
        outerGlow.addColorStop(1, 'rgba(129, 140, 248, 0)');
      } else {
        outerGlow.addColorStop(0, 'rgba(56, 189, 248, 0.3)');
        outerGlow.addColorStop(0.6, 'rgba(37, 99, 235, 0.12)');
        outerGlow.addColorStop(1, 'rgba(37, 99, 235, 0)');
      }

      ctx.fillStyle = outerGlow;
      ctx.beginPath();
      ctx.arc(centerX, centerY, baseRadius * 1.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
      ctx.clip();

      const bodyGrad = ctx.createLinearGradient(
        centerX - baseRadius,
        centerY - baseRadius,
        centerX + baseRadius,
        centerY + baseRadius
      );
      bodyGrad.addColorStop(0, '#0284c7');
      bodyGrad.addColorStop(0.55, '#0369a1');
      bodyGrad.addColorStop(1, '#1e3a8a');

      ctx.fillStyle = bodyGrad;
      ctx.fillRect(centerX - baseRadius, centerY - baseRadius, baseRadius * 2, baseRadius * 2);

      const swirlPhase = reducedMotion ? 0.6 : time;
      const cloudLayers = 4;
      for (let i = 0; i < cloudLayers; i++) {
        const offsetAngle = swirlPhase * (0.5 + i * 0.15) + (i * Math.PI) / 2;
        const cloudX = centerX + Math.cos(offsetAngle) * (baseRadius * 0.34);
        const cloudY = centerY + Math.sin(offsetAngle * 0.85) * (baseRadius * 0.3) + baseRadius * 0.1;
        const cloudRadius = baseRadius * 0.62;

        const cloudGrad = ctx.createRadialGradient(
          cloudX,
          cloudY,
          cloudRadius * 0.05,
          cloudX,
          cloudY,
          cloudRadius
        );
        cloudGrad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
        cloudGrad.addColorStop(0.45, 'rgba(224, 242, 254, 0.45)');
        cloudGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');

        ctx.fillStyle = cloudGrad;
        ctx.beginPath();
        ctx.arc(cloudX, cloudY, cloudRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      ctx.beginPath();
      ctx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    };

    const render = () => {
      if (mediaQuery.matches) {
        drawOrbFrame(true);
        return;
      }
      time += 0.03;
      drawOrbFrame(false);
      animId = requestAnimationFrame(render);
    };

    render();
    const handleChange = () => {
      cancelAnimationFrame(animId);
      render();
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => {
      cancelAnimationFrame(animId);
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, [state, audioLevel, speechEnergy]);

  const ariaLabel =
    state === 'listening'
      ? 'Voice microphone is active. Activate to stop listening and submit speech.'
      : state === 'speaking'
        ? 'Assistant is reading response aloud. Activate to stop speaking.'
        : state === 'thinking'
          ? 'Assistant is generating response.'
          : 'Start voice dictation with NYAYA Assistant';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={state === 'listening'}
      className="relative flex items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-sky-400 transition-transform hover:scale-[1.02] active:scale-[0.98]"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="w-[210px] h-[210px] sm:w-[250px] sm:h-[250px] drop-shadow-[0_16px_42px_rgba(37,99,235,0.4)]"
      />
    </button>
  );
};
