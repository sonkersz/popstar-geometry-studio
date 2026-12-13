# PopStar Geometry Studio

[Open the studio](https://popstar-geometry-studio.vercel.app/). All geometry, previews, registry storage and exports run in the browser. GitHub main is the Vercel deployment source.

## Workflow

1. Select a batch seed and individual number. The seed selects one of eight branching layouts and varies its proportions. Branch bias 5 retains the family’s default branch count. The body scale is a design input. Read the mesh bounds for actual dimensions.
2. Measure the pipe OD and print a fit coupon. Clearance adds to bore diameter in millimetres. Positive clearance gives a larger bore. The chamfer is limited to leave 0.8 mm at the mouth. Verify fit, supports, print orientation and retention physically.
3. Preview 10, 50 or 100 units on the seafloor. Click a shape to reveal its ID or reveal the entire set. Shuffle changes placement and rotation. Registration locks the batch parameters. The batch ZIP includes the clean binary STLs in mm and a registry manifest.
4. Search the registry and reopen a unit for its STL and four PNG reference views. View up to 100 search results together on the seafloor. Export JSON regularly and before moving browsers. The registry is local to the browser and origin. It stores recipes and regenerates files on demand. Registered radial v2 and canopy v3 batches keep their original generators. New batches use reef v4. Seeds 1040 and 1044 produce rounded forks, 1041 and 1046 produce sloping loops, and 1042, 1043, 1045 and 1047 produce lobed crowns. These seed examples assume no previous registration. Loop apertures are built into the family and independent of the optional transverse hole.

## Limits

Screening compares projected outer radii at 5-degree intervals for every sampled yaw. It removes the most discriminative 60-degree sector and uses the lower normalized RMS difference between clean and 6 mm dilated outlines. The default threshold is 6.5%. A run stops after ten attempts per requested unit on average. Incomplete sets cannot be committed as batches. Families can recur across seeds. The score is a heuristic, not a probability of diver recognition.

The seafloor uses a depth buffer from each export and approximate surface growth. The design view uses an expanded volumetric field. Neither predicts biological growth. Mesh checks do not certify strength, friction, durability or visibility underwater.

Through-hole diameter zero disables the transverse hole. A failed opening check requires changing dimensions or unit. Boolean tools use a closed STL in mm, centred at the specified X and Y and Z above the body base. Keep the tool clear of the socket. Modified solids are standalone exports only. Retain the source tools separately.

## Development

Static hosting must serve ES modules and WebAssembly. Pinned Three.js and Manifold runtime assets are committed in lib. For development use npm ci, npm test and npm run browser -- <preview-url> with Chrome and unzip available. Run npm run vendor to refresh the browser libraries after a dependency change. Preserve existing generator versions when changing geometry.
