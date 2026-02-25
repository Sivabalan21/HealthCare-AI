import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const BRAND   = [37, 99, 235];   // blue-600
const DARK    = [17, 24, 39];    // gray-900
const MID     = [75, 85, 99];    // gray-600
const LIGHT   = [156, 163, 175]; // gray-400
const RED     = [220, 38, 38];
const GREEN   = [22, 163, 74];
const YELLOW  = [202, 138, 4];
const BG_BLUE = [239, 246, 255]; // blue-50
const BG_GRAY = [249, 250, 251]; // gray-50

function fmt(d) {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch { return '—'; }
}

function addPage(doc) {
  doc.addPage();
  return doc.internal.pageSize.height;
}

// ── Write a section heading ──────────────────────────────────────────────────
function sectionHeading(doc, text, y) {
  doc.setFillColor(...BG_BLUE);
  doc.rect(14, y - 4, 182, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...BRAND);
  doc.text(text, 16, y + 1);
  doc.setTextColor(...DARK);
  return y + 10;
}

// ── Key-value grid ───────────────────────────────────────────────────────────
function kvGrid(doc, pairs, y, cols = 2) {
  const colW = 182 / cols;
  doc.setFontSize(8.5);
  let row = 0, col = 0;
  pairs.forEach(([label, value]) => {
    const x = 14 + col * colW;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...LIGHT);
    doc.text(label, x, y + row * 12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...DARK);
    doc.text(String(value || '—').substring(0, 38), x, y + row * 12 + 5);
    col++;
    if (col >= cols) { col = 0; row++; }
  });
  return y + (Math.ceil(pairs.length / cols)) * 12 + 4;
}

// ── Pill badges (allergies, conditions) ─────────────────────────────────────
function pills(doc, items, y, color = RED) {
  if (!items.length) return y + 6;
  doc.setFontSize(8);
  let x = 16;
  items.forEach((item) => {
    const w = doc.getTextWidth(item) + 6;
    if (x + w > 192) { x = 16; y += 8; }
    doc.setFillColor(...color.map(c => Math.min(255, c + 180)));
    doc.roundedRect(x, y - 4, w, 6, 1, 1, 'F');
    doc.setTextColor(...color);
    doc.text(item, x + 3, y);
    x += w + 3;
  });
  doc.setTextColor(...DARK);
  return y + 10;
}

// ── Severity color ───────────────────────────────────────────────────────────
function sevColor(sev) {
  if (!sev) return MID;
  if (sev === 'CRITICAL') return RED;
  if (sev === 'ABNORMAL') return YELLOW;
  return GREEN;
}

export function generateDischargePDF(data) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const PW  = doc.internal.pageSize.width;
  const PH  = doc.internal.pageSize.height;
  let   y   = 20;

  const { patient, allergies = [], chronicConditions = [], consultations = [],
    diagnoses = [], prescriptions = [], labResults = [], imaging = [],
    riskAlerts = [], billing, admissionDate, dischargeDate, generatedAt } = data;

  // ── Header bar ─────────────────────────────────────────────────────────────
  doc.setFillColor(...BRAND);
  doc.rect(0, 0, PW, 18, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('DISCHARGE SUMMARY', 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Generated: ${fmt(generatedAt)}`, PW - 14, 12, { align: 'right' });

  y = 26;

  // ── Patient info ────────────────────────────────────────────────────────────
  y = sectionHeading(doc, '1. PATIENT INFORMATION', y);
  y = kvGrid(doc, [
    ['Full Name',     `${patient.firstName} ${patient.lastName}`],
    ['MRN',          patient.mrn],
    ['Gender',       patient.gender || '—'],
    ['Date of Birth', fmt(patient.dob)],
    ['Blood Group',  patient.bloodGroup || '—'],
    ['Phone',        patient.phone || '—'],
    ['Admission Date', fmt(admissionDate)],
    ['Discharge Date', fmt(dischargeDate)],
  ], y);

  // Allergies
  if (allergies.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...RED);
    doc.text('! Known Allergies', 14, y); y += 5;
    y = pills(doc, allergies.map(a => `${a.allergen}${a.severity ? ` (${a.severity})` : ''}`), y, RED);
  }

  // Chronic conditions
  if (chronicConditions.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...BRAND);
    doc.text('Chronic Conditions', 14, y); y += 5;
    y = pills(doc, chronicConditions.map(c => c.name), y, BRAND);
  }

  y += 4;

  // ── Consultations ──────────────────────────────────────────────────────────
  if (consultations.length) {
    if (y > PH - 50) { doc.addPage(); y = 20; }
    y = sectionHeading(doc, `2. CONSULTATIONS & SOAP NOTES (${consultations.length})`, y);
    consultations.forEach((c, i) => {
      if (y > PH - 40) { doc.addPage(); y = 20; }
      doc.setFillColor(...BG_GRAY);
      doc.rect(14, y - 3, 182, 7, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...DARK);
      doc.text(`${i + 1}.  ${fmt(c.date)}  —  ${c.chiefComplaint || 'No complaint'}`, 16, y + 1);
      y += 8;
      c.notes?.forEach((n) => {
        const soap = [
          n.subjective && ['S (Subjective)', n.subjective],
          n.objective  && ['O (Objective)',  n.objective],
          n.assessment && ['A (Assessment)', n.assessment],
          n.plan       && ['P (Plan)',       n.plan],
          n.doctorNotes && ['Doctor Notes',  n.doctorNotes],
        ].filter(Boolean);
        soap.forEach(([label, text]) => {
          if (y > PH - 20) { doc.addPage(); y = 20; }
          doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...MID);
          doc.text(label + ':', 18, y);
          doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK);
          const lines = doc.splitTextToSize(text, 155);
          doc.text(lines, 50, y);
          y += lines.length * 4.5 + 2;
        });
      });
      y += 3;
    });
  }

  // ── Diagnoses ──────────────────────────────────────────────────────────────
  if (diagnoses.length) {
    if (y > PH - 40) { doc.addPage(); y = 20; }
    y = sectionHeading(doc, `3. DIAGNOSES (${diagnoses.length})`, y);
    autoTable(doc, {
      startY: y,
      head: [['ICD Code', 'Description', 'Primary']],
      body: diagnoses.map(d => [d.icdCode || '—', d.description || '—', d.isPrimary ? '✓' : '']),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: BRAND, textColor: [255,255,255], fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: BG_GRAY },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 6;
  }

  // ── Prescriptions ──────────────────────────────────────────────────────────
  if (prescriptions.length) {
    if (y > PH - 40) { doc.addPage(); y = 20; }
    y = sectionHeading(doc, `4. PRESCRIPTIONS (${prescriptions.length})`, y);
    autoTable(doc, {
      startY: y,
      head: [['Medication', 'Dosage', 'Frequency', 'Duration', 'Instructions']],
      body: prescriptions.map(p => [
        p.medication || '—', p.dosage || '—', p.frequency || '—',
        p.duration || '—', p.instructions || '—',
      ]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [20, 184, 166], textColor: [255,255,255], fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: BG_GRAY },
      margin: { left: 14, right: 14 },
      columnStyles: { 4: { cellWidth: 50 } },
    });
    y = doc.lastAutoTable.finalY + 6;
  }

  // ── Lab Results ────────────────────────────────────────────────────────────
  if (labResults.length) {
    if (y > PH - 40) { doc.addPage(); y = 20; }
    y = sectionHeading(doc, `5. LAB RESULTS (${labResults.length} reports)`, y);
    labResults.forEach((r) => {
      if (y > PH - 30) { doc.addPage(); y = 20; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...DARK);
      doc.text(`${r.fileName || 'Report'}  —  ${fmt(r.date)}  [${r.status}]`, 14, y);
      y += 5;
      if (r.items?.length) {
        autoTable(doc, {
          startY: y,
          head: [['Test Name', 'Value', 'Unit', 'Normal Range', 'Status']],
          body: r.items.map(i => [
            i.testName || '—', i.value || '—', i.unit || '—',
            i.normalRange || '—',
            { content: i.severity || '—', styles: { textColor: sevColor(i.severity), fontStyle: 'bold' } },
          ]),
          styles: { fontSize: 7.5, cellPadding: 1.5 },
          headStyles: { fillColor: [234, 88, 12], textColor: [255,255,255], fontStyle: 'bold', fontSize: 7.5 },
          alternateRowStyles: { fillColor: BG_GRAY },
          margin: { left: 14, right: 14 },
        });
        y = doc.lastAutoTable.finalY + 5;
      }
    });
  }

  // ── Imaging ────────────────────────────────────────────────────────────────
  if (imaging.length) {
    if (y > PH - 40) { doc.addPage(); y = 20; }
    y = sectionHeading(doc, `6. MEDICAL IMAGING (${imaging.length} studies)`, y);
    imaging.forEach((s) => {
      if (y > PH - 30) { doc.addPage(); y = 20; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...DARK);
      doc.text(`${s.modality}  ${s.bodyRegion ? '— ' + s.bodyRegion : ''}  |  ${fmt(s.studyDate)}  [${s.status}]`, 14, y);
      y += 5;
      if (s.extraction) {
        const rows = [];
        if (s.extraction.impression)    rows.push(['Impression',       s.extraction.impression]);
        if (s.extraction.findings)      rows.push(['Findings',         s.extraction.findings]);
        if (s.extraction.riskLevel)     rows.push(['Risk Level',       s.extraction.riskLevel]);
        if (s.extraction.criticalFindings) rows.push(['CRITICAL',   s.extraction.criticalFindings]);
        if (rows.length) {
          autoTable(doc, {
            startY: y,
            body: rows,
            styles: { fontSize: 7.5, cellPadding: 1.5 },
            columnStyles: { 0: { fontStyle: 'bold', cellWidth: 30, textColor: MID } },
            alternateRowStyles: { fillColor: BG_GRAY },
            margin: { left: 14, right: 14 },
          });
          y = doc.lastAutoTable.finalY + 5;
        }
      }
    });
  }

  // ── Risk Alerts ────────────────────────────────────────────────────────────
  if (riskAlerts.length) {
    if (y > PH - 40) { doc.addPage(); y = 20; }
    y = sectionHeading(doc, `7. RISK ALERTS (${riskAlerts.length})`, y);
    autoTable(doc, {
      startY: y,
      head: [['Alert', 'Severity', 'Risk Score', 'Status', 'Date']],
      body: riskAlerts.map(a => [
        a.title || '—',
        { content: a.severity || '—', styles: { textColor: sevColor(a.severity), fontStyle: 'bold' } },
        a.riskScore ? a.riskScore.toFixed(1) : '—',
        a.status || '—',
        fmt(a.createdAt),
      ]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [220, 38, 38], textColor: [255,255,255], fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: BG_GRAY },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 6;
  }

  // ── Billing ────────────────────────────────────────────────────────────────
  if (billing?.invoices?.length) {
    if (y > PH - 40) { doc.addPage(); y = 20; }
    y = sectionHeading(doc, '8. BILLING SUMMARY', y);

    billing.invoices.forEach((inv, i) => {
      if (y > PH - 30) { doc.addPage(); y = 20; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...DARK);
      doc.text(`Invoice ${i + 1}  —  ${inv.status}  ${inv.isManualOverride ? '[Manual Override]' : ''}`, 14, y);
      y += 5;
      const items = Array.isArray(inv.lineItems) ? inv.lineItems : [];
      if (items.length) {
        autoTable(doc, {
          startY: y,
          head: [['Description', 'Qty', 'Unit Price', 'Amount']],
          body: items.map(li => [
            li.description, li.quantity,
            `$${parseFloat(li.unitPrice).toFixed(2)}`,
            `$${(li.unitPrice * li.quantity).toFixed(2)}`,
          ]),
          styles: { fontSize: 8, cellPadding: 2 },
          headStyles: { fillColor: [22, 163, 74], textColor: [255,255,255], fontStyle: 'bold', fontSize: 8 },
          alternateRowStyles: { fillColor: BG_GRAY },
          margin: { left: 14, right: 14 },
          columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right' }, 3: { halign: 'right', fontStyle: 'bold' } },
        });
        y = doc.lastAutoTable.finalY + 3;
      }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
      doc.text(`Total: $${parseFloat(inv.totalAmount || 0).toFixed(2)}`, PW - 14, y, { align: 'right' });
      y += 6;
    });

    // Summary totals box
    if (y > PH - 30) { doc.addPage(); y = 20; }
    doc.setFillColor(...BG_GRAY);
    doc.rect(14, y, 182, 22, 'F');
    doc.setFontSize(9); doc.setFont('helvetica', 'bold');
    const tots = [
      ['Total Charged', `$${billing.totalCharged.toFixed(2)}`],
      ['Total Paid',    `$${billing.totalPaid.toFixed(2)}`],
      ['Balance Due',   `$${billing.balance.toFixed(2)}`],
    ];
    tots.forEach(([l, v], i) => {
      doc.setTextColor(...MID);  doc.text(l, 20 + i * 60, y + 8);
      doc.setTextColor(...DARK); doc.text(v, 20 + i * 60, y + 16);
    });
    y += 26;
  }

  // ── Page numbers + footer ──────────────────────────────────────────────────
  const total = doc.internal.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...LIGHT);
    doc.text(`Page ${p} of ${total}`, PW - 14, PH - 6, { align: 'right' });
    doc.text('CONFIDENTIAL — Healthcare AI Platform', 14, PH - 6);
    doc.setDrawColor(...LIGHT);
    doc.line(14, PH - 9, PW - 14, PH - 9);
  }

  // ── Save ───────────────────────────────────────────────────────────────────
  const filename = `discharge-summary-${patient.mrn || patient.id?.substring(0,8)}-${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
}