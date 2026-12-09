# Exploration laboratory — fixed-side and focus modes

User feedback on PR #65: popup jumps violate R02; random positions in crowded graphs violate R01. Other nodes may be covered; selected entity may not. Approved A fixed-side menu, B focus, C focus with rings.

- A: right in landscape, below in narrow portrait. One stable shell, no collision search against neighbors. Camera moves minimally to reserve room. Shell reveals from the anchor and retracts before detaching; form content stays in same shell. Explicit Actions opens/reopens; selection can open quick mode but not focus.
- B: explicit focus shifts the camera to left/top subject region and keeps surrounding world coordinates intact. Right/bottom information area, same contextual operations. Save original camera on entry; exit restores it. Retarget from displayed frame, no separate RAF.
- C: same as B with rings representing actual fixture hierarchy counts, not fictitious work progress. Ring appearance shares focus transition. No production data.
- Use bounded clock, shared CameraMotion, stable screen-side geometry, clipping from anchor, noninteractive exiting UI, reduced motion. Do not cover selected marker/label in intermediate frames. Narrow composition deterministic by stage size, not neighbor collisions.
- Test fixed-side invariants, camera fit and restore, interrupted reveal, actual intermediate DOM geometry, reduced motion, crowded and mobile. Test and benchmark CI before any production integration. The old production inspector remains unchanged.
