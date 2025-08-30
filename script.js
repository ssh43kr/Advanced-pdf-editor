let pdfDoc = null;
let pdfBytes = null;
let currentPage = 1;
let totalPages = 1;
let currentTool = 'text';
let fabricCanvas = null;
let annotations = [];

document.getElementById('pdf-upload').addEventListener('change', handleFileSelect);
document.getElementById('drop-zone').addEventListener('click', () => document.getElementById('pdf-upload').click());
document.getElementById('drop-zone').addEventListener('dragover', (e) => {
    e.preventDefault();
    e.target.classList.add('dragover');
});
document.getElementById('drop-zone').addEventListener('dragleave', (e) => {
    e.target.classList.remove('dragover');
});
document.getElementById('drop-zone').addEventListener('drop', (e) => {
    e.preventDefault();
    e.target.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file && file.type.match('pdf')) {
        document.getElementById('pdf-upload').files = e.dataTransfer.files;
        handleFileSelect({ target: { files: [file] } });
    }
});

async function handleFileSelect(event) {
    const file = event.target.files[0];
    if (!file || !file.type.match('pdf')) {
        alert('Please upload a valid PDF file.');
        return;
    }

    const arrayBuffer = await file.arrayBuffer();
    pdfBytes = new Uint8Array(arrayBuffer);

    // Load PDF with PDF.js
    pdfjsLib.getDocument({ data: pdfBytes }).promise.then(doc => {
        pdfDoc = doc;
        totalPages = doc.numPages;
        currentPage = 1;
        document.getElementById('page-info').textContent = Page ${currentPage} of ${totalPages};
        document.getElementById('edit-section').style.display = 'block';
        document.getElementById('download-btn').disabled = false;
        renderPage(currentPage);
        initializeFabricCanvas();
        detectFormFields();
    }).catch(err => {
        console.error('Error loading PDF:', err);
        alert('Failed to load PDF.');
    });
}

function initializeFabricCanvas() {
    const canvas = document.getElementById('pdf-canvas');
    fabricCanvas = new fabric.Canvas(canvas);
    fabricCanvas.setHeight(canvas.height);
    fabricCanvas.setWidth(canvas.width);
    fabricCanvas.on('mouse:down', handleCanvasClick);
    fabricCanvas.freeDrawingBrush = new fabric.PencilBrush(fabricCanvas);
}

function renderPage(pageNum) {
    pdfDoc.getPage(pageNum).then(page => {
        const canvas = document.getElementById('pdf-canvas');
        const context = canvas.getContext('2d');
        const viewport = page.getViewport({ scale: 1.5 });

        canvas.height = viewport.height;
        canvas.width = viewport.width;
        fabricCanvas.setHeight(canvas.height);
        fabricCanvas.setWidth(canvas.width);

        page.render({
            canvasContext: context,
            viewport: viewport
        }).promise.then(() => {
            // Restore annotations for the current page
            fabricCanvas.clear();
            annotations.filter(a => a.page === pageNum).forEach(a => {
                if (a.type === 'text') {
                    fabricCanvas.add(new fabric.Text(a.text, {
                        left: a.x,
                        top: a.y,
                        fontSize: a.fontSize,
                        fill: unwrapRgb(a.color)
                    }));
                } else if (a.type === 'highlight') {
                    fabricCanvas.add(new fabric.Rect({
                        left: a.x,
                        top: a.y,
                        width: a.width,
                        height: a.height,
                        fill: a.color,
                        opacity: 0.3
                    }));
                }
            });
        }).catch(err => {
            console.error('Error rendering page:', err);
        });
    });
}

function switchTool(tool) {
    currentTool = tool;
    document.querySelectorAll('.tools').forEach(t => t.style.display = 'none');
    document.getElementById(${tool}-tools).style.display = 'block';
    fabricCanvas.isDrawingMode = (tool === 'draw');
    if (tool === 'draw') {
        fabricCanvas.freeDrawingBrush.color = document.getElementById('draw-color').value;
        fabricCanvas.freeDrawingBrush.width = parseInt(document.getElementById('brush-size').value);
    }
}

function handleCanvasClick(event) {
    if (currentTool === 'text') {
        const text = document.getElementById('text-input').value;
        if (!text) return;
        const fontSize = parseInt(document.getElementById('font-size').value);
        const color = document.getElementById('text-color').value;
        const { left, top } = event.absolutePointer;

        fabricCanvas.add(new fabric.Text(text, { left, top, fontSize, fill: color }));
        annotations.push({ page: currentPage, type: 'text', text, x: left, y: top, fontSize, color });
    } else if (currentTool === 'highlight') {
        const color = document.getElementById('highlight-color').value;
        fabricCanvas.add(new fabric.Rect({
            left: event.absolutePointer.left,
            top: event.absolutePointer.top,
            width: 100,
            height: 20,
            fill: color,
            opacity: 0.3
        }));
        annotations.push({
            page: currentPage,
            type: 'highlight',
            x: event.absolutePointer.left,
            y: event.absolutePointer.top,
            width: 100,
            height: 20,
            color
        });
    }
}

async function detectFormFields() {
    const pdfDocLib = await PDFLib.PDFDocument.load(pdfBytes);
    const form = pdfDocLib.getForm();
    const fields = form.getFields();
    const select = document.getElementById('form-fields');
    select.innerHTML = '<option value="">Select a field</option>';
    fields.forEach((field, i) => {
        const option = document.createElement('option');
        option.value = i;
        option.textContent = field.getName() || Field ${i + 1};
        select.appendChild(option);
    });
}

async function fillFormField() {
    const select = document.getElementById('form-fields');
    const value = document.getElementById('form-value').value;
    const index = parseInt(select.value);
    if (!value || isNaN(index)) {
        alert('Please select a field and enter a value.');
        return;
    }

    const pdfDocLib = await PDFLib.PDFDocument.load(pdfBytes);
    const form = pdfDocLib.getForm();
    const fields = form.getFields();
    const field = fields[index];
    if (field instanceof PDFLib.PDFTextField) {
        field.setText(value);
    } else if (field instanceof PDFLib.PDFCheckBox) {
        field.check();
    }
    pdfBytes = await pdfDocLib.save();
    renderPage(currentPage);
}

async function runOCR() {
    const canvas = document.getElementById('pdf-canvas');
    const imageData = canvas.toDataURL('image/png');
    Tesseract.recognize(imageData, 'eng').then(({ data: { text } }) => {
        alert('Extracted text:\n' + text);
        // Optionally, add extracted text to the PDF
        annotations.push({ page: currentPage, type: 'text', text, x: 50, y: 50, fontSize: 12, color: '#000000' });
        fabricCanvas.add(new fabric.Text(text, { left: 50, top: 50, fontSize: 12, fill: '#000000' }));
    }).catch(err => {
        console.error('OCR error:', err);
        alert('Failed to perform OCR.');
    });
}

function previousPage() {
    if (currentPage > 1) {
        currentPage--;
        document.getElementById('page-info').textContent = Page ${currentPage} of ${totalPages};
        renderPage(currentPage);
    }
}

function nextPage() {
    if (currentPage < totalPages) {
        currentPage++;
        document.getElementById('page-info').textContent = Page ${currentPage} of ${totalPages};
        renderPage(currentPage);
    }
}

async function downloadPDF() {
    if (!pdfBytes) {
        alert('No PDF to download.');
        return;
    }

    const pdfDocLib = await PDFLib.PDFDocument.load(pdfBytes);
    for (const anno of annotations) {
        if (anno.page === currentPage) {
            const page = pdfDocLib.getPage(anno.page - 1);
            if (anno.type === 'text') {
                page.drawText(anno.text, {
                    x: anno.x,
                    y: page.getHeight() - anno.y,
                    size: anno.fontSize,
                    font: await pdfDocLib.embedFont(PDFLib.StandardFonts.Helvetica),
                    color: parseRgb(anno.color)
                });
            } else if (anno.type === 'highlight') {
                page.drawRectangle({
                    x: anno.x,
                    y: page.getHeight() - anno.y - anno.height,
                    width: anno.width,
                    height: anno.height,
                    color: parseRgb(anno.color),
                    opacity: 0.3
                });
            }
        }
    }

    const password = document.getElementById('pdf-password').value;
    if (password) {
        pdfDocLib.setUserPassword(password);
        pdfDocLib.setOwnerPassword(password);
    }

    const newPdfBytes = await pdfDocLib.save();
    const blob = new Blob([newPdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'edited_pdf.pdf';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function parseRgb(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    return PDFLib.rgb(r, g, b);
}

function unwrapRgb(rgb) {
    return #${Math.round(rgb.r * 255).toString(16).padStart(2, '0')}${Math.round(rgb.g * 255).toString(16).padStart(2, '0')}${Math.round(rgb.b * 255).toString(16).padStart(2, '0')};
}