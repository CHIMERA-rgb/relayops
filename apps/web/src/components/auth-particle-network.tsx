import { useEffect, useRef } from "react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
}

interface ProtectedZone {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function AuthParticleNetwork() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");

    if (!canvas || !context) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pointer = { x: -1000, y: -1000 };
    const protectedElements = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".auth-topbar-brand, .auth-pillar-icon, .auth-product-badge, .auth-flow-node",
      ),
    );

    let width = 0;
    let height = 0;
    let frameId = 0;
    let particles: Particle[] = [];
    let protectedZones: ProtectedZone[] = [];

    function updateProtectedZones() {
      const padding = 12;

      protectedZones = protectedElements.map((element) => {
        const rect = element.getBoundingClientRect();

        return {
          x: rect.left - padding,
          y: rect.top - padding,
          width: rect.width + padding * 2,
          height: rect.height + padding * 2,
        };
      });
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;

      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      context!.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.min(
        220,
        Math.max(85, Math.round((width * height) / 9500)),
      );

      const columns = Math.ceil(
        Math.sqrt(count * (width / Math.max(height, 1))),
      );
      const rows = Math.ceil(count / columns);
      const cellWidth = width / columns;
      const cellHeight = height / rows;

      particles = Array.from({ length: count }, (_, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);

        return {
          x: (column + 0.02 + Math.random() * 0.96) * cellWidth,
          y: (row + 0.02 + Math.random() * 0.96) * cellHeight,
          vx: (Math.random() - 0.5) * 0.42,
          vy: (Math.random() - 0.5) * 0.32,
          radius: Math.random() * 0.9 + 0.7,
          phase: Math.random() * Math.PI * 2,
        };
      });

      updateProtectedZones();
      draw(false);
    }

    function draw(animate: boolean, time = 0) {
      context!.clearRect(0, 0, width, height);
      context!.save();

      context!.beginPath();
      context!.rect(0, 0, width, height);

      for (const zone of protectedZones) {
        context!.rect(zone.x, zone.y, zone.width, zone.height);
      }

      context!.clip("evenodd");

      for (const particle of particles) {
        if (animate) {
          const drift = time * 0.00035 + particle.phase;

          particle.vx += Math.sin(drift) * 0.002;
          particle.vy += Math.cos(drift * 0.83) * 0.002;

          const dx = pointer.x - particle.x;
          const dy = pointer.y - particle.y;
          const distance = Math.hypot(dx, dy);

          if (distance < 190 && distance > 1) {
            const force = (1 - distance / 190) * 0.004;
            particle.vx += (dx / distance) * force;
            particle.vy += (dy / distance) * force;
          }

          particle.vx *= 0.9992;
          particle.vy *= 0.9992;

          const speed = Math.hypot(particle.vx, particle.vy);
          const maxSpeed = 0.42;

          if (speed > maxSpeed) {
            particle.vx = (particle.vx / speed) * maxSpeed;
            particle.vy = (particle.vy / speed) * maxSpeed;
          }

          particle.x += particle.vx;
          particle.y += particle.vy;

          if (particle.x < 0 || particle.x > width) particle.vx *= -1;
          if (particle.y < 0 || particle.y > height) particle.vy *= -1;

          particle.x = Math.max(0, Math.min(width, particle.x));
          particle.y = Math.max(0, Math.min(height, particle.y));
        }

        context!.beginPath();
        context!.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context!.fillStyle = "rgba(125, 210, 245, 0.88)";
        context!.fill();
      }

      for (let i = 0; i < particles.length; i += 1) {
        for (let j = i + 1; j < particles.length; j += 1) {
          const a = particles[i]!;
          const b = particles[j]!;
          const distance = Math.hypot(a.x - b.x, a.y - b.y);

          if (distance > 160) continue;

          const opacity = (1 - distance / 160) * 0.32;

          context!.beginPath();
          context!.moveTo(a.x, a.y);
          context!.lineTo(b.x, b.y);
          context!.strokeStyle = `rgba(86, 177, 220, ${opacity})`;
          context!.lineWidth = 0.75;
          context!.stroke();
        }
      }

      if (pointer.x >= 0 && pointer.y >= 0) {
        for (const particle of particles) {
          const distance = Math.hypot(
            pointer.x - particle.x,
            pointer.y - particle.y,
          );

          if (distance > 190) continue;

          context!.beginPath();
          context!.moveTo(pointer.x, pointer.y);
          context!.lineTo(particle.x, particle.y);
          context!.strokeStyle = `rgba(105, 205, 245, ${(1 - distance / 190) * 0.48})`;
          context!.lineWidth = 0.9;
          context!.stroke();
        }
      }

      context!.restore();
    }

    function animate(time: number) {
      draw(true, time);
      frameId = window.requestAnimationFrame(animate);
    }

    function startAnimation() {
      window.cancelAnimationFrame(frameId);

      if (!reducedMotion.matches && !document.hidden) {
        frameId = window.requestAnimationFrame(animate);
      }
    }

    function handlePointerMove(event: PointerEvent) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    }

    function handlePointerLeave() {
      pointer.x = -1000;
      pointer.y = -1000;
    }

    function handleMotionPreferenceChange() {
      if (reducedMotion.matches) {
        window.cancelAnimationFrame(frameId);
        draw(false);
      } else {
        startAnimation();
      }
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        window.cancelAnimationFrame(frameId);
      } else {
        startAnimation();
      }
    }

    const resizeObserver = new ResizeObserver(updateProtectedZones);
    protectedElements.forEach((element) => resizeObserver.observe(element));

    resize();

    window.addEventListener("resize", resize);
    window.addEventListener("scroll", updateProtectedZones, { passive: true });
    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    window.addEventListener("pointerleave", handlePointerLeave);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    reducedMotion.addEventListener("change", handleMotionPreferenceChange);

    startAnimation();

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", updateProtectedZones);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerleave", handlePointerLeave);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      reducedMotion.removeEventListener("change", handleMotionPreferenceChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="auth-particle-canvas"
      aria-hidden="true"
    />
  );
}
