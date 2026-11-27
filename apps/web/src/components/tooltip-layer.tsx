import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface TooltipState {
  text: string;
  anchorTop: number;
  anchorBottom: number;
  anchorCenter: number;
  top: number;
  left: number;
  placement: "top" | "bottom";
}

const SELECTOR = "[data-tooltip]";
const VIEWPORT_PADDING = 12;
const TOOLTIP_GAP = 9;

export function TooltipLayer() {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!tooltip || !tooltipRef.current) return;

    const rect = tooltipRef.current.getBoundingClientRect();
    const above = tooltip.anchorTop - VIEWPORT_PADDING;
    const below = window.innerHeight - tooltip.anchorBottom - VIEWPORT_PADDING;

    const placement =
      below >= rect.height + TOOLTIP_GAP || below >= above ? "bottom" : "top";

    const top =
      placement === "top"
        ? tooltip.anchorTop - TOOLTIP_GAP
        : tooltip.anchorBottom + TOOLTIP_GAP;

    const minLeft = VIEWPORT_PADDING + rect.width / 2;
    const maxLeft = window.innerWidth - VIEWPORT_PADDING - rect.width / 2;
    const left =
      minLeft > maxLeft
        ? window.innerWidth / 2
        : Math.min(Math.max(tooltip.anchorCenter, minLeft), maxLeft);

    if (
      tooltip.top === top &&
      tooltip.left === left &&
      tooltip.placement === placement
    ) {
      return;
    }

    setTooltip((current) =>
      current ? { ...current, top, left, placement } : null,
    );
  }, [tooltip]);

  useEffect(() => {
    let activeTarget: HTMLElement | null = null;
    let animationFrame = 0;

    const hide = () => {
      activeTarget = null;
      setTooltip(null);
    };

    const update = () => {
      if (!activeTarget?.isConnected) {
        hide();
        return;
      }

      const text = activeTarget.dataset.tooltip?.trim();
      if (!text) {
        hide();
        return;
      }

      const rect = activeTarget.getBoundingClientRect();
      const horizontalOffset = activeTarget.matches(".api-status-trigger")
        ? 56
        : 0;

      setTooltip({
        text,
        anchorTop: rect.top,
        anchorBottom: rect.bottom,
        anchorCenter: rect.left + rect.width / 2 + horizontalOffset,
        top: rect.bottom + TOOLTIP_GAP,
        left: rect.left + rect.width / 2 + horizontalOffset,
        placement: "bottom",
      });
    };

    const scheduleUpdate = () => {
      cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(update);
    };

    const findTarget = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return null;

      const element = target.closest<HTMLElement>(SELECTOR);
      if (!element || element.closest(".sidebar")) return null;

      return element;
    };

    const handlePointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;

      const target = findTarget(event.target);
      if (!target || target === activeTarget) return;

      activeTarget = target;
      scheduleUpdate();
    };

    const handlePointerOut = (event: PointerEvent) => {
      if (!activeTarget) return;
      if (findTarget(event.relatedTarget) === activeTarget) return;

      hide();
    };

    const handleFocusIn = (event: FocusEvent) => {
      const target = findTarget(event.target);
      if (!target) return;

      activeTarget = target;
      scheduleUpdate();
    };

    const handleFocusOut = (event: FocusEvent) => {
      if (!activeTarget) return;
      if (findTarget(event.relatedTarget) === activeTarget) return;

      hide();
    };

    document.addEventListener("pointerover", handlePointerOver);
    document.addEventListener("pointerout", handlePointerOut);
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    document.addEventListener("scroll", scheduleUpdate, true);
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      cancelAnimationFrame(animationFrame);
      document.removeEventListener("pointerover", handlePointerOver);
      document.removeEventListener("pointerout", handlePointerOut);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      document.removeEventListener("scroll", scheduleUpdate, true);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, []);

  if (!tooltip) return null;

  return createPortal(
    <div
      ref={tooltipRef}
      className={`app-tooltip app-tooltip-${tooltip.placement}`}
      role="tooltip"
      aria-hidden="true"
      style={{ top: tooltip.top, left: tooltip.left }}
    >
      {tooltip.text}
    </div>,
    document.body,
  );
}
