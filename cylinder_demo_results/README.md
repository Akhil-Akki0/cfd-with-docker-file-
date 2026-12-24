# Cylinder Airflow Demo

The local OpenFOAM case ran to iteration 300 using air at 25 m/s, zero inflow angle and a coarse mesh. The final values below come from `log.simpleFoam.stage2`.

| Quantity | Final solver output |
| --- | --- |
| Drag coefficient Cd | 3.267389 |
| Lift coefficient Cl | -0.004329848 |
| Total force in the x direction | 250.1595 N |
| Reference area used by the case | 0.200 m² |
| Maximum mesh non-orthogonality | 62.58° |
| Maximum mesh skewness | 2.78 |

The mesh passed OpenFOAM's `checkMesh`. The website displayed a mesh warning. The final initial residuals included approximately 2.87e-4 for Ux, 1.10e-3 for Uz and 6.58e-5 for p. Reaching 300 iterations does not establish convergence to 1e-5.

The reference area strongly affects Cd and Cl. Verify the intended projected area and force directions before using these values for engineering decisions. This is a coarse trial, not a validated design result.

The `VTK` folder contains the exported XML VTK files for iteration 300. `internal.vtu` contains the internal mesh and fields. The website's viewer reported that it could not read valid 3D POINTS data, so use a VTK-compatible viewer for these files. The Chrome summary displayed an earlier-stage Cd of 4.05211. The final-stage log gives the values above.
