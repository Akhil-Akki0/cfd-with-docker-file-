import struct
import math

def generate_cylinder_stl(radius=0.5, height=1.0, segments=32, filename="cylinder.stl"):
    """Generate a binary STL file for a cylinder centered at origin, aligned with Z-axis."""
    triangles = []
    
    for i in range(segments):
        theta1 = 2 * math.pi * i / segments
        theta2 = 2 * math.pi * (i + 1) / segments
        
        x1 = radius * math.cos(theta1)
        y1 = radius * math.sin(theta1)
        x2 = radius * math.cos(theta2)
        y2 = radius * math.sin(theta2)
        
        # Top face (z = height/2)
        triangles.append(((0.0, 0.0, 1.0), (0.0, 0.0, height/2), (x1, y1, height/2), (x2, y2, height/2)))
        
        # Bottom face (z = -height/2)
        triangles.append(((0.0, 0.0, -1.0), (0.0, 0.0, -height/2), (x2, y2, -height/2), (x1, y1, -height/2)))
        
        # Side faces
        nx = math.cos((theta1 + theta2) / 2)
        ny = math.sin((theta1 + theta2) / 2)
        
        triangles.append(((nx, ny, 0.0), (x1, y1, -height/2), (x2, y2, -height/2), (x1, y1, height/2)))
        triangles.append(((nx, ny, 0.0), (x2, y2, height/2), (x1, y1, height/2), (x2, y2, -height/2)))
    
    with open(filename, 'wb') as f:
        # 80-byte header
        header = b'Cylinder STL generated for CFD testing'
        header = header + b'\x00' * (80 - len(header))
        f.write(header)
        # Triangle count (UINT32 little-endian)
        triangle_count = len(triangles)
        f.write(struct.pack('<I', triangle_count))
        print(f"Writing triangle count: {triangle_count} (0x{triangle_count:08x})")
        
        for normal, v1, v2, v3 in triangles:
            # Normal vector (3 floats)
            f.write(struct.pack('<3f', *normal))
            # Vertex 1 (3 floats)
            f.write(struct.pack('<3f', *v1))
            # Vertex 2 (3 floats)
            f.write(struct.pack('<3f', *v2))
            # Vertex 3 (3 floats)
            f.write(struct.pack('<3f', *v3))
            # Attribute byte count (UINT16)
            f.write(struct.pack('<H', 0))
    
    print(f"Generated {filename} with {len(triangles)} triangles")

if __name__ == "__main__":
    generate_cylinder_stl()