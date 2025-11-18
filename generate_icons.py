#!/usr/bin/env python3
"""
Generate simple placeholder icons for the browser extension
"""

from PIL import Image, ImageDraw, ImageFont
import os

def create_icon(size, output_path):
    """Create a simple icon with transfer symbol"""
    # Create image with gradient background
    img = Image.new('RGB', (size, size), color='white')
    draw = ImageDraw.Draw(img)
    
    # Draw gradient background
    for i in range(size):
        color_value = int(102 + (118 - 102) * (i / size))
        draw.line([(0, i), (size, i)], fill=(color_value, 126, 234))
    
    # Draw transfer arrows (simplified)
    arrow_color = (255, 255, 255)
    arrow_width = max(2, size // 20)
    
    # Right arrow
    center_y = size // 2
    arrow_start = size // 4
    arrow_end = 3 * size // 4
    arrow_size = size // 8
    
    # Horizontal line
    draw.line([(arrow_start, center_y - size // 10), (arrow_end, center_y - size // 10)], 
              fill=arrow_color, width=arrow_width)
    # Arrow head
    draw.polygon([
        (arrow_end - arrow_size, center_y - size // 10 - arrow_size),
        (arrow_end, center_y - size // 10),
        (arrow_end - arrow_size, center_y - size // 10 + arrow_size)
    ], fill=arrow_color)
    
    # Left arrow (below)
    draw.line([(arrow_end, center_y + size // 10), (arrow_start, center_y + size // 10)], 
              fill=arrow_color, width=arrow_width)
    # Arrow head
    draw.polygon([
        (arrow_start + arrow_size, center_y + size // 10 - arrow_size),
        (arrow_start, center_y + size // 10),
        (arrow_start + arrow_size, center_y + size // 10 + arrow_size)
    ], fill=arrow_color)
    
    # Save
    img.save(output_path)
    print(f"Created {output_path}")

def main():
    # Create icons directory
    os.makedirs('icons', exist_ok=True)
    
    # Generate icons in different sizes
    create_icon(16, 'icons/icon16.png')
    create_icon(48, 'icons/icon48.png')
    create_icon(128, 'icons/icon128.png')
    
    print("\nIcons generated successfully!")
    print("You can replace these with custom designs if desired.")

if __name__ == "__main__":
    try:
        main()
    except ImportError:
        print("PIL (Pillow) not installed. Installing...")
        os.system("pip install Pillow --break-system-packages")
        main()
