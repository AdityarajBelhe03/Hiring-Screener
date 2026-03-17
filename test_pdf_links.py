import pymupdf
import pymupdf4llm

# Create a dummy PDF with an embedded link
doc = pymupdf.open()
page = doc.new_page()

text_point = pymupdf.Point(50, 50)
rect = pymupdf.Rect(50, 30, 200, 60)

# Add text that acts as the link
page.insert_text(text_point, "My GitHub Profile", fontsize=12)

# Create a URI link over the text
link = {"kind": pymupdf.LINK_URI, "from": rect, "uri": "https://github.com/adityaraj0"\}
page.insert_link(link)

doc.save("test_link.pdf")
doc.close()

# Now parse it with pymupdf4llm
md_text = pymupdf4llm.to_markdown("test_link.pdf")
print("--- MARKDOWN OUTPUT ---")
print(md_text)
print("-----------------------")
