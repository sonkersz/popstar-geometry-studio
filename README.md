# PopStar Geometry Studio

[Open the studio](https://popstar-geometry-studio.vercel.app/). All geometry, previews, registry storage and exports run in the browser. GitHub main is the Vercel deployment source.

## Workflow

1. Select a batch seed and individual number. The seed selects one of eight branching layouts and varies its proportions. Branch bias 5 retains the family’s default branch count. The body scale is a design input. Read the mesh bounds for actual dimensions.
2. Measure the pipe OD and print a fit coupon. Clearance adds to bore diameter in millimetres. Positive clearance gives a larger bore. The chamfer is limited to leave 0.8 mm at the mouth. Verify fit, supports, print orientation and retention physically.
3. Preview 10, 15, 20, 50 or 100 units on the seafloor. Click a marker for a close-up or reveal the IDs for the site. Shuffle changes placement and rotation. Registration locks the batch parameters. The batch ZIP includes the clean binary STLs in mm and a registry manifest.
4. Search the registry and reopen a unit for its STL and four PNG reference views. View up to 100 search results together on the seafloor. Export JSON regularly and before moving browsers. The registry is local to the browser and origin. It stores recipes and regenerates files on demand. Registered radial v2 and canopy v3 batches keep their original generators. New batches use reef v4. Seeds 1040 and 1044 produce rounded forks, 1041 and 1046 produce sloping loops, and 1042, 1043, 1045 and 1047 produce lobed crowns. These seed examples assume no previous registration. Loop apertures are built into the family and independent of the optional transverse hole.

## Underwater comparison

Start with a single batch of 15. The default scenario uses 0.20 m centre spacing with slight jitter, 5 m nominal visibility and a 22° angle off vertical. These are adjustable viewing assumptions. The scene places the identifiers directly on a synthetic seabed. It does not include the complete PopStar frame.

Drag to orbit, scroll or pinch to change distance, or use the camera sliders. Click a marker and use the arrows to move between individuals. Fit site returns to the full set. Save PNG captures the camera view, with IDs only when revealed.

For a matched comparison, select Heavy and save a photo. Click Show clean and save a second photo at the same angle. Show growth restores the previous pattern. Change growth pattern tests a different distribution with the same setting. Clean, Light and Heavy are visual presets with no implied exposure duration. Reset returns to the default settings and layout.

## Limits

Screening compares projected outer radii at 5-degree intervals for every sampled yaw. It removes the most discriminative 60-degree sector and uses the lower normalized RMS difference between clean and 6 mm dilated outlines. The default threshold is 6.5%. A run stops after ten attempts per requested unit on average. Incomplete sets cannot be committed as batches. Families can recur across seeds. The score is a heuristic, not a probability of diver recognition.

The seafloor uses a separate render mesh from each binary STL. Spatially correlated patches displace surface vertices and place raised colonies. Coverage adjusts the distribution, and growth sets a nominal displacement scale in millimetres. Neither is a calibrated measurement. Thick deposits may visually intersect or obscure openings. Water haze, suspended particles and lighting approximate viewing conditions. The Design slider remains a uniform volumetric preview. Neither mode predicts real biofouling, PETG performance or identification accuracy. Simulation settings never change printable files or registry recipes. Mesh checks do not certify strength, friction, durability or visibility underwater.

Through-hole diameter zero disables the transverse hole. A failed opening check requires changing dimensions or unit. Boolean tools use a closed STL in mm, centred at the specified X and Y and Z above the body base. Keep the tool clear of the socket. Modified solids are standalone exports only. Retain the source tools separately.

## Development

Static hosting must serve ES modules and WebAssembly. Pinned Three.js and Manifold runtime assets are committed in lib. For development use npm ci, npm test and npm run browser -- <preview-url> with Chrome and unzip available. Run npm run vendor to refresh the browser libraries after a dependency change. Preserve existing generator versions when changing geometry.
