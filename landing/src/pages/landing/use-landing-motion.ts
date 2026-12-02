import { useLayoutEffect } from "react";

export function useLandingMotion() {
  useLayoutEffect(() => {
    const root = document.getElementById("root");
    if (!root) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const listeners = new AbortController();
    const { signal } = listeners;
    const frames = new Map<HTMLElement, number>();
    const revealed = root.querySelectorAll<HTMLElement>("section h2,.bento,.stats,.tabs,.collapse,.overflow-x-auto.rounded-box");

    document.documentElement.classList.add("js");
    revealed.forEach((element, index) => {
      if (element.closest(".hero")) return;
      element.classList.add("rv");
      element.style.transitionDelay = `${index % 3 * 90}ms`;
    });

    const observer = new IntersectionObserver(entries => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("in");
        observer.unobserve(target);
        if (reduced) continue;
        for (const stat of target.querySelectorAll<HTMLElement>("[data-n]")) {
          const value = Number(stat.dataset.n);
          const start = performance.now();

          function tick(now: number) {
            const progress = Math.min(1, (now - start) / 1400);
            stat.textContent = Math.round(value * (1 - (1 - progress) ** 3)).toLocaleString(document.documentElement.lang);
            if (progress < 1) frames.set(stat, requestAnimationFrame(tick));
            else frames.delete(stat);
          }

          frames.set(stat, requestAnimationFrame(tick));
        }
      }
    }, { threshold: 0.2 });
    root.querySelectorAll(".rv,.bars,[data-n]").forEach(element => observer.observe(element));

    const header = root.querySelector("header");
    window.addEventListener("scroll", () => header?.classList.toggle("s", scrollY > 40), { passive: true, signal });

    for (const card of root.querySelectorAll<HTMLElement>(".bento")) {
      card.addEventListener("pointermove", event => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
        card.style.setProperty("--my", `${event.clientY - rect.top}px`);
      }, { signal });
    }

    const tilt = root.querySelector<HTMLElement>("#tilt");
    const preview = tilt?.parentElement;
    if (tilt && preview && !reduced && matchMedia("(pointer:fine)").matches) {
      preview.addEventListener("pointermove", event => {
        const rect = preview.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        tilt.style.transform = `perspective(1400px) rotateY(${x * 4}deg) rotateX(${-y * 3}deg)`;
      }, { signal });
      preview.addEventListener("pointerleave", () => { tilt.style.transform = ""; }, { signal });
    }

    return () => {
      listeners.abort();
      observer.disconnect();
      frames.forEach(id => cancelAnimationFrame(id));
      document.documentElement.classList.remove("js");
      revealed.forEach(element => {
        element.classList.remove("rv", "in");
        element.style.removeProperty("transition-delay");
      });
      header?.classList.remove("s");
      tilt?.style.removeProperty("transform");
    };
  }, []);
}
