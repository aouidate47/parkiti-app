import fitz
import os
p = 'src/Created by Ayoub Aouiate.pdf'
out_dir = 'src/pdf_pages'
os.makedirs(out_dir, exist_ok=True)
doc = fitz.open(p)
for i in range(doc.page_count):
    pix = doc[i].get_pixmap(matrix=fitz.Matrix(2, 2))
    fn = os.path.join(out_dir, f'page_{i+1}.png')
    pix.save(fn)
    print('saved', fn)
print('done', doc.page_count)
