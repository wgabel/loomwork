# Accessibility acceptance

Target WCAG 2.2 AA as a design goal, not a compliance claim. Native HTML before ARIA. Provide accessible names, semantic headings/landmarks, visible focus, labels and logical keyboard order. For canvas, provide an equivalent keyboard/screen-reader path for finding, selecting, expanding, inspecting and editing entities without per-node DOM mirrors.

- Contrast: 4.5:1 normal text, 3:1 large text; meaningful nontext state/control boundaries meet applicable 3:1 criteria. Do not encode state in color alone.
- Reachable at 320 CSS px and 200% zoom where applicable; workspace controls must not be clipped or obscured by panels. Canvas itself can be two-dimensional and scroll/pan; surrounding controls cannot rely on that exception.
- Aim for 44 px touch controls; meet applicable 24 CSS px minimum or documented spacing exception.
- Visible focus, Escape dismissal, restore focus to trigger, prevent focus behind modal overlays; nonmodal inspector stays navigable. Use semantic tree controls with documented key behavior.
- Announce changes, errors, saving and conflict with appropriate live regions; retain drafts on recoverable errors. Include reduced-motion behavior.
- Test actual browser keyboard navigation, 320/390 px widths, zoom, accessible names, contrast, long content, disabled and async states. Record manual assistive-tech checks separately from automated tests. Never call a source audit a full accessibility certification.
