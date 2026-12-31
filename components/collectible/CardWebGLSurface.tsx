'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  Color,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
} from 'three';
import { CARD_FRAGMENT_SHADER, CARD_VERTEX_SHADER } from '@/lib/cardShader';

export interface CardShaderFrameState {
  mx: number;
  my: number;
  hover: number;
  time: number;
}

export interface CardWebGLHandle {
  renderFrame: (state: CardShaderFrameState) => void;
}

interface CardWebGLSurfaceProps {
  accentRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  picked: boolean;
  isChampion: boolean;
  onModeChange?: (mode: 'webgl' | 'css') => void;
}

/**
 * Full-bleed Three.js WebGL shader canvas for a single collectible card.
 *
 * Resource-safety guarantees:
 * - Creates its `<canvas>` programmatically inside the effect and removes it on cleanup
 *   (React StrictMode double-mount safe).
 * - Probes WebGL availability before constructing `THREE.WebGLRenderer`; falls back
 *   silently to CSS mode with zero uncaught errors if WebGL is unavailable or lost.
 * - Uses `preserveDrawingBuffer: true` so the last rendered frame stays crisp while the
 *   parent pauses `requestAnimationFrame` at rest.
 * - Cleanly disposes geometry, material, renderer, and explicitly releases the WebGL
 *   context (`WEBGL_lose_context`) on unmount so repeated voting gauntlets never hit
 *   browser context limits.
 */
export const CardWebGLSurface = forwardRef<CardWebGLHandle, CardWebGLSurfaceProps>(
  function CardWebGLSurface({ accentRgb, secondaryRgb, picked, isChampion, onModeChange }, ref) {
    const hostRef = useRef<HTMLDivElement>(null);
    const engineRef = useRef<{
      renderer: WebGLRenderer;
      scene: Scene;
      camera: OrthographicCamera;
      material: ShaderMaterial;
      lastFrame: CardShaderFrameState;
    } | null>(null);

    const onModeChangeRef = useRef(onModeChange);
    onModeChangeRef.current = onModeChange;

    const latestStaticRef = useRef({ accentRgb, secondaryRgb, picked, isChampion });
    latestStaticRef.current = { accentRgb, secondaryRgb, picked, isChampion };

    useImperativeHandle(
      ref,
      () => ({
        renderFrame(frame: CardShaderFrameState) {
          const engine = engineRef.current;
          if (!engine) return;
          engine.lastFrame = frame;
          const u = engine.material.uniforms;
          u.uMouse.value.set(frame.mx, 1 - frame.my);
          u.uHover.value = frame.hover;
          u.uTime.value = frame.time;
          engine.renderer.render(engine.scene, engine.camera);
        },
      }),
      [],
    );

    // Mount / dispose the Three.js WebGL context cleanly
    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;

      const canvas = document.createElement('canvas');
      canvas.className = 'cc-webgl-canvas';
      canvas.setAttribute('aria-hidden', 'true');

      const ctxAttrs: WebGLContextAttributes = {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'default',
        preserveDrawingBuffer: true,
      };

      let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
      try {
        gl =
          (canvas.getContext('webgl2', ctxAttrs) as WebGL2RenderingContext | null) ??
          (canvas.getContext('webgl', ctxAttrs) as WebGLRenderingContext | null);
      } catch {
        gl = null;
      }

      if (!gl) {
        onModeChangeRef.current?.('css');
        return;
      }

      let renderer: WebGLRenderer;
      try {
        renderer = new WebGLRenderer({
          canvas,
          context: gl,
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: true,
        });
      } catch {
        try {
          gl.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {
          // Ignore if browser already released the context
        }
        onModeChangeRef.current?.('css');
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setClearColor(0xf8f9fc, 1);

      const scene = new Scene();
      const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const geometry = new PlaneGeometry(2, 2);

      const init = latestStaticRef.current;
      const rect = host.getBoundingClientRect();
      const initW = Math.max(1, Math.round(rect.width || 320));
      const initH = Math.max(1, Math.round(rect.height || 440));

      const material = new ShaderMaterial({
        vertexShader: CARD_VERTEX_SHADER,
        fragmentShader: CARD_FRAGMENT_SHADER,
        depthWrite: false,
        depthTest: false,
        uniforms: {
          uMouse: { value: new Vector2(0.5, 0.5) },
          uHover: { value: 0 },
          uTime: { value: 0 },
          uResolution: { value: new Vector2(initW, initH) },
          uAccent: { value: new Color(...init.accentRgb) },
          uAccentSecondary: { value: new Color(...init.secondaryRgb) },
          uPicked: { value: init.picked ? 1 : 0 },
          uChampion: { value: init.isChampion ? 1 : 0 },
        },
      });

      const quad = new Mesh(geometry, material);
      scene.add(quad);

      renderer.setSize(initW, initH, false);
      host.appendChild(canvas);

      const engine = {
        renderer,
        scene,
        camera,
        material,
        lastFrame: { mx: 0.5, my: 0.5, hover: 0, time: 0 },
      };
      engineRef.current = engine;
      onModeChangeRef.current?.('webgl');

      // Render crisp initial static frame
      renderer.render(scene, camera);

      const handleContextLost = (event: Event) => {
        event.preventDefault();
        engineRef.current = null;
        onModeChangeRef.current?.('css');
      };
      canvas.addEventListener('webglcontextlost', handleContextLost, false);

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(entries => {
          const entry = entries[0];
          if (!entry || !engineRef.current) return;
          const w = Math.max(1, Math.round(entry.contentRect.width));
          const h = Math.max(1, Math.round(entry.contentRect.height));
          if (w === material.uniforms.uResolution.value.x && h === material.uniforms.uResolution.value.y) {
            return;
          }
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          renderer.setSize(w, h, false);
          material.uniforms.uResolution.value.set(w, h);
          renderer.render(scene, camera);
        });
        ro.observe(host);
      }

      return () => {
        engineRef.current = null;
        ro?.disconnect();
        canvas.removeEventListener('webglcontextlost', handleContextLost, false);
        scene.remove(quad);
        geometry.dispose();
        material.dispose();
        renderer.dispose();
        try {
          const loseCtx = gl?.getExtension('WEBGL_lose_context');
          loseCtx?.loseContext();
        } catch {
          // Ignore if browser already released the context
        }
        if (canvas.parentNode === host) {
          host.removeChild(canvas);
        }
      };
    }, []);

    // Update static uniforms (accent colors, picked/champion state) without recreating the context
    const [ar, ag, ab] = accentRgb;
    const [sr, sg, sb] = secondaryRgb;
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;
      const u = engine.material.uniforms;
      u.uAccent.value.setRGB(ar, ag, ab);
      u.uAccentSecondary.value.setRGB(sr, sg, sb);
      u.uPicked.value = picked ? 1 : 0;
      u.uChampion.value = isChampion ? 1 : 0;
      engine.renderer.render(engine.scene, engine.camera);
    }, [ar, ag, ab, sr, sg, sb, picked, isChampion]);

    return <div ref={hostRef} className="cc-webgl-host" aria-hidden="true" />;
  },
);
