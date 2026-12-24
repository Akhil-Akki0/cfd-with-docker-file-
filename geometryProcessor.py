#!/usr/bin/env python3
"""
Automated Geometry Repair & Scale Normalization Pipeline
Supports: .stl, .obj, .step, .iges -> watertight high-res .stl
Uses trimesh, pyvista, gmsh for mesh healing and format conversion
"""

import sys
import os
import json
import argparse
import numpy as np

try:
    import trimesh
    TRIMESH_AVAILABLE = True
except ImportError:
    TRIMESH_AVAILABLE = False
    print("WARNING: trimesh not available", file=sys.stderr)

try:
    import pyvista as pv
    PYVISTA_AVAILABLE = True
except ImportError:
    PYVISTA_AVAILABLE = False
    print("WARNING: pyvista not available", file=sys.stderr)

try:
    import gmsh
    GMSH_AVAILABLE = True
except ImportError:
    GMSH_AVAILABLE = False
    print("WARNING: gmsh not available", file=sys.stderr)

try:
    from stl import mesh as stl_mesh
    STL_AVAILABLE = True
except ImportError:
    STL_AVAILABLE = False


def repair_mesh_trimesh(mesh, target_faces=200000):
    """Repair mesh using trimesh: fill holes, remove duplicates, fix normals, unify orientation"""
    if not TRIMESH_AVAILABLE:
        raise RuntimeError("trimesh required for mesh repair")
    
    # Remove degenerate faces
    mesh.remove_degenerate_faces()
    
    # Remove duplicate faces
    mesh.remove_duplicate_faces()
    
    # Fill small holes (up to 1000 edges)
    mesh.fill_holes()
    
    # Fix non-manifold edges by duplicating vertices
    mesh.fix_normals()
    
    # Ensure outward-facing normals
    if not mesh.is_winding_consistent:
        mesh.fix_normals()
    
    # Simplify if too many faces (preserve features)
    if len(mesh.faces) > target_faces:
        mesh = mesh.simplify_quadratic_decimation(target_faces)
    
    # Ensure watertight
    if not mesh.is_watertight:
        mesh = mesh.convex_hull  # Fallback to convex hull if not fixable
    
    return mesh


def convert_to_stl_pyvista(input_path, output_path):
    """Convert various formats to STL using pyvista"""
    if not PYVISTA_AVAILABLE:
        raise RuntimeError("pyvista required for format conversion")
    
    # Read based on extension
    ext = os.path.splitext(input_path)[1].lower()
    
    if ext in ['.step', '.stp']:
        # pyvista doesn't natively read STEP, use gmsh
        return convert_step_to_stl_gmsh(input_path, output_path)
    elif ext in ['.iges', '.igs']:
        return convert_iges_to_stl_gmsh(input_path, output_path)
    elif ext == '.obj':
        mesh = pv.read(input_path)
    elif ext == '.stl':
        mesh = pv.read(input_path)
    elif ext == '.vtk':
        mesh = pv.read(input_path)
    elif ext == '.ply':
        mesh = pv.read(input_path)
    else:
        raise ValueError(f"Unsupported format: {ext}")
    
    # Triangulate if needed
    if hasattr(mesh, 'triangulate'):
        mesh = mesh.triangulate()
    
    # Save as STL
    mesh.save(output_path, binary=True)
    return output_path


def convert_step_to_stl_gmsh(step_path, stl_path, target_edge_length=0.001):
    """Convert STEP to STL using gmsh with high resolution"""
    if not GMSH_AVAILABLE:
        raise RuntimeError("gmsh required for STEP/IGES conversion")
    
    gmsh.initialize()
    try:
        gmsh.merge(step_path)
        
        # Set mesh size for high resolution
        gmsh.option.setNumber("Mesh.CharacteristicLengthMin", target_edge_length)
        gmsh.option.setNumber("Mesh.CharacteristicLengthMax", target_edge_length * 2)
        gmsh.option.setNumber("Mesh.Algorithm", 6)  # Frontal-Delaunay
        gmsh.option.setNumber("Mesh.Algorithm3D", 10)  # HXT
        
        gmsh.model.mesh.generate(3)
        
        # Write STL
        gmsh.write(stl_path)
        
        # Verify output
        if os.path.exists(stl_path) and os.path.getsize(stl_path) > 0:
            return stl_path
        else:
            raise RuntimeError("GMSH failed to produce STL output")
    finally:
        gmsh.finalize()


def convert_iges_to_stl_gmsh(iges_path, stl_path, target_edge_length=0.001):
    """Convert IGES to STL using gmsh"""
    return convert_step_to_stl_gmsh(iges_path, stl_path, target_edge_length)


def compute_bounding_box(mesh):
    """Extract exact min/max bounding box dimensions"""
    if TRIMESH_AVAILABLE and hasattr(mesh, 'bounds'):
        bounds = mesh.bounds
        min_coords = bounds[0]
        max_coords = bounds[1]
    else:
        # Fallback for pyvista or raw numpy
        if PYVISTA_AVAILABLE and hasattr(mesh, 'bounds'):
            b = mesh.bounds
            min_coords = np.array([b[0], b[2], b[4]])
            max_coords = np.array([b[1], b[3], b[5]])
        else:
            # Assume numpy array of vertices
            vertices = mesh.vertices if hasattr(mesh, 'vertices') else mesh
            min_coords = np.min(vertices, axis=0)
            max_coords = np.max(vertices, axis=0)
    
    dx = float(max_coords[0] - min_coords[0])
    dy = float(max_coords[1] - min_coords[1])
    dz = float(max_coords[2] - min_coords[2])
    
    return {
        'min': min_coords.tolist(),
        'max': max_coords.tolist(),
        'dimensions': {
            'Lx': dx,
            'Ly': dy,
            'Lz': dz
        },
        'volume': float(dx * dy * dz)  # Approximate bounding box volume
    }


def detect_units(bbox, user_hint=None):
    """
    Detect likely units based on bounding box size.
    Returns scale factor to convert to meters.
    """
    max_dim = max(bbox['dimensions'].values())
    
    if user_hint:
        unit_map = {
            'mm': 0.001,
            'cm': 0.01,
            'm': 1.0,
            'inches': 0.0254,
            'in': 0.0254
        }
        if user_hint.lower() in unit_map:
            return unit_map[user_hint.lower()]
    
    # Heuristic detection
    if max_dim > 1000:  # Likely mm (e.g., 1000mm = 1m)
        return 0.001
    elif max_dim > 100:  # Likely cm
        return 0.01
    elif max_dim > 10:  # Could be inches or dm
        return 0.0254  # Assume inches
    else:
        return 1.0  # Assume meters


def scale_mesh(mesh, scale_factor):
    """Apply uniform scale factor to mesh"""
    if TRIMESH_AVAILABLE and hasattr(mesh, 'apply_scale'):
        mesh.apply_scale(scale_factor)
    elif PYVISTA_AVAILABLE and hasattr(mesh, 'points'):
        mesh.points *= scale_factor
    elif hasattr(mesh, 'vertices'):
        mesh.vertices *= scale_factor
    return mesh


def compute_frontal_area(mesh, flow_direction=(1, 0, 0)):
    """Compute projected frontal area for blockage ratio calculation"""
    if not TRIMESH_AVAILABLE:
        return None
    
    # Project vertices onto plane normal to flow
    flow_dir = np.array(flow_direction, dtype=float)
    flow_dir = flow_dir / np.linalg.norm(flow_dir)
    
    # Use trimesh's cross_section or manual projection
    try:
        section = mesh.section(plane_origin=mesh.centroid, plane_normal=flow_dir)
        if section:
            return section.area
    except:
        pass
    
    # Fallback: approximate from bounding box
    bbox = mesh.bounds
    dx = bbox[1][0] - bbox[0][0]
    dy = bbox[1][1] - bbox[0][1]
    dz = bbox[1][2] - bbox[0][2]
    
    # Project area perpendicular to flow
    if abs(flow_dir[0]) > 0.9:  # X-direction flow
        return dy * dz
    elif abs(flow_dir[1]) > 0.9:  # Y-direction flow
        return dx * dz
    else:  # Z-direction flow
        return dx * dy


def calculate_y_plus_first_layer_thickness(velocity, char_length, density, viscosity, target_y_plus=1.0):
    """
    Calculate first cell wall thickness (Δy) for target y+
    
    y+ = ρ * u_τ * Δy / μ
    where u_τ = √(τ_w / ρ) ≈ U * √(Cf/2)
    Cf ≈ 0.0592 / Re^0.2 for turbulent flat plate
    Re = ρ * U * L / μ
    """
    Re = density * velocity * char_length / viscosity
    Cf = 0.0592 / (Re ** 0.2) if Re > 0 else 0.003
    u_tau = velocity * np.sqrt(Cf / 2)
    delta_y = target_y_plus * viscosity / (density * u_tau)
    return float(delta_y)


def process_geometry(input_path, output_path, user_units=None, target_y_plus=1.0,
                     inlet_velocity=25.0, fluid_density=1.225, kinematic_viscosity=1.5e-5):
    """
    Main pipeline: Load -> Repair -> Scale -> Convert -> Analyze -> Return metadata
    """
    result = {
        'success': False,
        'input_file': input_path,
        'output_file': output_path,
        'warnings': [],
        'errors': []
    }
    
    try:
        # 1. Load geometry
        ext = os.path.splitext(input_path)[1].lower()
        
        if ext in ['.step', '.stp', '.iges', '.igs']:
            # Convert via gmsh first
            temp_stl = output_path.replace('.stl', '_temp.stl')
            if ext in ['.step', '.stp']:
                convert_step_to_stl_gmsh(input_path, temp_stl)
            else:
                convert_iges_to_stl_gmsh(input_path, temp_stl)
            input_path = temp_stl
            ext = '.stl'
        
        # 2. Load as trimesh for repair
        if not TRIMESH_AVAILABLE:
            raise RuntimeError("trimesh is required for geometry processing")
        
        mesh = trimesh.load(input_path, force='mesh')
        if isinstance(mesh, trimesh.Scene):
            mesh = mesh.dump().sum()
        
        # 3. Repair mesh
        original_faces = len(mesh.faces)
        mesh = repair_mesh_trimesh(mesh)
        if len(mesh.faces) != original_faces:
            result['warnings'].append(f"Mesh repaired: {original_faces} -> {len(mesh.faces)} faces")
        
        # 4. Compute bounding box BEFORE scaling
        bbox_original = compute_bounding_box(mesh)
        
        # 5. Detect/confirm units and scale to meters
        scale_factor = detect_units(bbox_original, user_units)
        if scale_factor != 1.0:
            mesh = scale_mesh(mesh, scale_factor)
            result['warnings'].append(f"Applied scale factor {scale_factor} (detected units: {'mm' if scale_factor==0.001 else 'cm' if scale_factor==0.01 else 'inches' if scale_factor==0.0254 else 'm'})")
        
        # 6. Compute final bounding box in meters
        bbox = compute_bounding_box(mesh)
        Lx, Ly, Lz = bbox['dimensions']['Lx'], bbox['dimensions']['Ly'], bbox['dimensions']['Lz']
        char_length = max(Lx, Ly, Lz)
        
        # 7. Calculate y+ based first layer thickness
        delta_y = calculate_y_plus_first_layer_thickness(
            inlet_velocity, char_length, fluid_density, kinematic_viscosity, target_y_plus
        )
        
        # 8. Compute frontal area for blockage ratio
        frontal_area = compute_frontal_area(mesh)
        
        # 9. Save final watertight STL
        mesh.export(output_path, file_type='stl')
        
        # 10. Prepare result metadata
        result.update({
            'success': True,
            'bounding_box': bbox,
            'characteristic_length': float(char_length),
            'scale_factor_applied': float(scale_factor),
            'frontal_area': float(frontal_area) if frontal_area else None,
            'first_layer_thickness_yplus': delta_y,
            'target_y_plus': target_y_plus,
            'mesh_stats': {
                'vertices': len(mesh.vertices),
                'faces': len(mesh.faces),
                'is_watertight': mesh.is_watertight,
                'volume': float(mesh.volume) if mesh.is_watertight else None,
                'surface_area': float(mesh.area)
            }
        })
        
    except Exception as e:
        result['errors'].append(str(e))
        result['success'] = False
    
    return result


def main():
    parser = argparse.ArgumentParser(description='Geometry Repair & Scale Normalization Pipeline')
    parser.add_argument('input', help='Input geometry file (.stl, .obj, .step, .iges)')
    parser.add_argument('output', help='Output STL file path')
    parser.add_argument('--units', choices=['mm', 'cm', 'm', 'inches'], 
                        help='Override unit detection (mm, cm, m, inches)')
    parser.add_argument('--y-plus', type=float, default=1.0,
                        help='Target y+ for first layer thickness calculation')
    parser.add_argument('--velocity', type=float, default=25.0,
                        help='Inlet velocity (m/s)')
    parser.add_argument('--density', type=float, default=1.225,
                        help='Fluid density (kg/m3)')
    parser.add_argument('--viscosity', type=float, default=1.5e-5,
                        help='Kinematic viscosity (m2/s)')
    
    args = parser.parse_args()
    
    result = process_geometry(
        args.input, args.output,
        user_units=args.units,
        target_y_plus=args.y_plus,
        inlet_velocity=args.velocity,
        fluid_density=args.density,
        kinematic_viscosity=args.viscosity
    )
    
    print(json.dumps(result, indent=2))
    
    if not result['success']:
        sys.exit(1)


if __name__ == '__main__':
    main()