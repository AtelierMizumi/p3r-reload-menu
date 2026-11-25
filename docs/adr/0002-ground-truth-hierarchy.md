# Ground-truth hierarchy

Evidence is ranked so conflicts have one answer:

1. **Extracted Data** from the installed paks (our extractor, CUE4Parse) is authoritative for assets, geometry, layout tables, curves, materials, text and audio.
2. **Reference Footage** is authoritative for anything only observable at runtime (easing, timing, compositing results, Fixture State, navigation order) and is the acceptance target for visuals. When footage and Extracted Data disagree on a final visual, footage wins and the conflict is logged in `docs/re/discrepancies.md`.
3. **Community type libraries** (`p3rpc.nativetypes`, `UE.Toolkit.GeneratedTypes`) are authoritative only for type, field and enum names/layouts.
4. **Legacy RE documents** are Leads: never valid provenance on their own.

Third-party web remakes (`deltea/p3r-pause-menu`, `persona_3_reload_pause_menu`) are quarantined: not a source of code or values. Their bundled raw game capture `other/p3r-ui.mp4` may be registered as Reference Footage.
