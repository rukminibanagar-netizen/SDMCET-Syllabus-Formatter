import React, { useEffect, useRef } from 'react';
import { calculatePoPsoAverages } from '../services/syllabusParser';
import { BOS_DEFAULT_FORMATTING } from '../constants/bosFormatting';
import {
  isScheme2026,
  SCHEME_2026_CONFIG,
  parseLtpsl2026,
  calculatePoAverages2026,
  sanitizePoInput2026,
} from '../constants/schemeConfigs';

// ---------------------------------------------------------------------------
// Format text to HTML with markdown bolding (**word**) and automatic subtopic bolding
// ---------------------------------------------------------------------------
export function textToFormattedHtml(text) {
  if (text === null || text === undefined) return '';
  const s = String(text);

  const lines = s.split(/\r?\n/);
  const formattedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return '';
    if (trimmed.includes('**')) return line;
    const match = line.match(/^(\s*)([A-Za-z0-9, /&()\-]+?):\s*(.*)$/);
    if (match) {
      const indent = match[1];
      const heading = match[2].trim();
      const rest = match[3];
      if (heading.length >= 3 && heading.length <= 65) {
        return `${indent}**${heading}:** ${rest}`;
      }
    }
    return line;
  });

  let html = formattedLines.join('\n');
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong class="font-bold">$1</strong>');
  html = html.replace(/\r?\n/g, '<br/>');
  return html;
}

export function htmlToMarkdownText(html) {
  if (!html) return '';
  let s = html
    .replace(/<(?:b|strong)\b[^>]*>(.*?)<\/(?:b|strong)>/gi, '**$1**')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<div>(.*?)<\/div>/gi, '\n$1')
    .replace(/<p>(.*?)<\/p>/gi, '\n$1\n');
  const tmp = document.createElement('div');
  tmp.innerHTML = s;
  return tmp.textContent || tmp.innerText || '';
}

export function renderFormattedText(text) {
  if (text === null || text === undefined) return '';
  const formatted = textToFormattedHtml(String(text));
  const regex = /(\*\*.*?\*\*|<(?:b|strong)\b[^>]*>.*?<\/(?:b|strong)>|<br\s*\/?>)/gi;
  const parts = formatted.split(regex);
  return parts.map((part, i) => {
    if (!part) return null;
    if (part.toLowerCase().startsWith('<br')) {
      return <br key={i} />;
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return <strong key={i} className="font-bold">{part.slice(2, -2)}</strong>;
    }
    const htmlMatch = part.match(/^<(?:b|strong)\b[^>]*>(.*?)<\/(?:b|strong)>$/i);
    if (htmlMatch) {
      return <strong key={i} className="font-bold">{htmlMatch[1]}</strong>;
    }
    return part;
  });
}

// ---------------------------------------------------------------------------
// Click-to-edit text. The text is edited directly inside the formatted page and
// saved back to the course when you click away (or press Enter on a one-line field).
//  - Esc cancels the edit.
//  - Ctrl+B / Cmd+B toggles bold formatting.
//  - Pasting inserts plain text cleanly.
// ---------------------------------------------------------------------------
function EditableText({
  value,
  onCommit,
  placeholder,
  numeric = false,
  multiline = false,
  richText = false,
  className = '',
  as: Tag = 'span',
}) {
  const ref = useRef(null);
  const text = String(value ?? '');

  useEffect(() => {
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    if (richText || text.includes('**') || text.includes('<b') || text.includes('<strong')) {
      const targetHtml = textToFormattedHtml(text);
      if (el.innerHTML !== targetHtml) el.innerHTML = targetHtml;
    } else {
      if (el.textContent !== text) el.textContent = text;
    }
  }, [text, richText]);

  const handleBlur = () => {
    const el = ref.current;
    if (!el) return;
    let next;
    if (richText || el.innerHTML.includes('<strong') || el.innerHTML.includes('<b')) {
      next = htmlToMarkdownText(el.innerHTML);
    } else {
      next = el.innerText.replace(/\u00a0/g, ' ').replace(/\n+$/, '');
    }
    next = multiline ? next.trim() : next.replace(/\s*\n\s*/g, ' ').trim();
    if (numeric) {
      const n = parseInt(next, 10);
      next = Number.isNaN(n) ? 0 : n;
    }
    if (String(next) !== text) onCommit(next);
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
      e.preventDefault();
      document.execCommand('bold', false, null);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (richText || text.includes('**')) {
        ref.current.innerHTML = textToFormattedHtml(text);
      } else {
        ref.current.textContent = text;
      }
      ref.current.blur();
    } else if (e.key === 'Enter' && !multiline) {
      e.preventDefault();
      ref.current.blur();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, multiline ? pasted : pasted.replace(/\s*\n\s*/g, ' '));
  };

  return (
    <Tag
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      role="textbox"
      aria-label={placeholder}
      data-placeholder={placeholder}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      dangerouslySetInnerHTML={{
        __html:
          richText || text.includes('**') || text.includes('<b>') || text.includes('<strong')
            ? textToFormattedHtml(text)
            : text
              ? String(text)
              : '',
      }}
      className={`editable-field ${multiline ? 'whitespace-pre-wrap' : ''} ${className}`}
    />
  );
}

// Plain text when the page is read-only, click-to-edit when `editable` is on.
function Ed({ editable, value, fallback, multiline, richText, as: Tag = 'span', className = '', ...rest }) {
  if (editable) {
    return (
      <EditableText
        value={value}
        multiline={multiline}
        richText={richText}
        as={Tag}
        className={className}
        {...rest}
      />
    );
  }
  const shown = value === '' || value === null || value === undefined ? fallback ?? '' : value;
  return (
    <Tag className={`${multiline ? 'whitespace-pre-line' : ''} ${className}`}>
      {richText ? renderFormattedText(shown) : shown}
    </Tag>
  );
}

// ---------------------------------------------------------------------------
// Standardize Semester label (e.g. 5, "5", "Semester 5" -> "V Semester")
// ---------------------------------------------------------------------------
export function formatSemester(sem, course, schemeId) {
  const is2026 = isScheme2026(schemeId || course?.schemeId || course?.scheme);
  let s = String(sem || '').trim();
  const code = course?.code || '';
  if (!is2026) {
    const codeSemMatch = code.match(/22[A-Z0-9]{3,5}([1-8])\d{2}/i);
    if (codeSemMatch && (!s || s === '1' || s === 'I Semester' || s === 'I Semester B.E.')) {
      s = codeSemMatch[1];
    }
  }

  const numMatch = s.match(/\d+/);
  const romanMap = {
    1: 'I Semester',
    2: 'II Semester',
    3: 'III Semester',
    4: 'IV Semester',
    5: 'V Semester',
    6: 'VI Semester',
    7: 'VII Semester',
    8: 'VIII Semester',
  };
  if (numMatch && romanMap[numMatch[0]]) {
    return romanMap[numMatch[0]];
  }
  const romanOnlyMatch = s.match(/^(I|II|III|IV|V|VI|VII|VIII)(\s+Semester)?$/i);
  if (romanOnlyMatch) {
    return `${romanOnlyMatch[1].toUpperCase()} Semester`;
  }
  return s || (is2026 ? 'I Semester' : 'V Semester');
}

// ---------------------------------------------------------------------------
// Standardize Official BoS Footer Left: "III Year B. E. (CSE): 2026-27"
// (Matching exact layout from user Image 1 top snippet & PDF)
// ---------------------------------------------------------------------------
export function formatBoSFooterLeft(footerLeft, course, schemeId) {
  if (footerLeft && /Year.*:\s*\d{4}/i.test(footerLeft)) {
    return footerLeft;
  }

  const is2026 = isScheme2026(schemeId || course?.schemeId || course?.scheme);
  const code = String(course?.code || '');

  if (is2026) {
    let semNum = 1;
    const rawSem = course?.semester || footerLeft || '1';
    const numMatch = String(rawSem).match(/\d+/);
    if (numMatch) {
      semNum = parseInt(numMatch[0], 10);
    } else {
      const rm = String(rawSem).trim().toUpperCase();
      const romanIdx = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'].indexOf(rm.split(/\s+/)[0]);
      if (romanIdx >= 0) semNum = romanIdx + 1;
    }

    const romanYears = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
    const yearRoman = romanYears[Math.ceil(semNum / 2)] || 'I';

    const deptLabel =
      course?.departmentCode ||
      course?.department ||
      course?.departmentName ||
      '';
    let deptCode = String(deptLabel || '').trim();
    if (deptCode.length > 10) {
      const upper = deptCode.toUpperCase();
      if (upper.includes('COMPUTER SCIENCE')) deptCode = 'CSE';
      else if (upper.includes('INFORMATION SCIENCE')) deptCode = 'ISE';
      else if (upper.includes('ELECTRONICS') && upper.includes('COMMUNICATION')) deptCode = 'ECE';
      else if (upper.includes('ELECTRICAL')) deptCode = 'EEE';
      else if (upper.includes('MECHANICAL')) deptCode = 'ME';
      else if (upper.includes('CIVIL')) deptCode = 'CV';
      else if (upper.includes('CHEMICAL')) deptCode = 'CH';
      else if (upper.includes('ARTIFICIAL') || upper.includes('AI')) deptCode = 'AIML';
      else if (upper.includes('MATHEMATICS')) deptCode = 'MATH';
      else if (upper.includes('PHYSICS')) deptCode = 'PHY';
      else if (upper.includes('CHEMISTRY')) deptCode = 'CHY';
      else if (upper.includes('UNIVERSAL HUMAN VALUES')) deptCode = 'UHV';
    }
    deptCode = deptCode || 'DEPT';

    const isPg =
      code.toUpperCase().startsWith('26P') ||
      String(course?.category || '').toLowerCase() === 'pg' ||
      String(footerLeft || '').toLowerCase().includes('m.tech') ||
      String(footerLeft || '').toLowerCase().includes('pg');
    const degree = isPg ? 'M. Tech.' : 'B. E.';

    const now = new Date();
    const curYr = now.getFullYear();
    const startYr = now.getMonth() >= 5 ? curYr : curYr - 1;
    let ay = `${startYr}-${String(startYr + 1).slice(2)}`;
    if (course?.academicYear && /20\d{2}/.test(course.academicYear)) {
      const yr = parseInt(course.academicYear.match(/20\d{2}/)[0], 10);
      ay = `${yr}-${String(yr + 1).slice(2)}`;
    }

    return `${yearRoman} Year ${degree} (${deptCode}): ${ay}`;
  }

  let semNum = 5;
  const codeSemMatch = code.match(/22[A-Z0-9]{3,5}([1-8])\d{2}/i);
  if (codeSemMatch) {
    semNum = parseInt(codeSemMatch[1], 10);
  } else {
    const rawSem = course?.semester || footerLeft || '5';
    const numMatch = String(rawSem).match(/\d+/);
    if (numMatch) semNum = parseInt(numMatch[0], 10);
  }

  const romanYears = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
  const yearRoman = romanYears[Math.ceil(semNum / 2)] || 'III';

  let deptCode = 'CSE';
  if (code.includes('UCS') || code.includes('CSE')) deptCode = 'CSE';
  else if (code.includes('UEC') || code.includes('ECE')) deptCode = 'ECE';
  else if (code.includes('UIS') || code.includes('ISE')) deptCode = 'ISE';
  else if (code.includes('UME') || code.includes('MECH')) deptCode = 'ME';
  else if (code.includes('UCV') || code.includes('CIVIL')) deptCode = 'CV';
  else if (code.includes('UEE') || code.includes('EEE')) deptCode = 'EEE';
  else if (footerLeft) {
    const fUpper = footerLeft.toUpperCase();
    if (fUpper.includes('CSE') || fUpper.includes('COMPUTER')) deptCode = 'CSE';
    else if (fUpper.includes('ECE') || fUpper.includes('ELECTRONICS')) deptCode = 'ECE';
    else if (fUpper.includes('ISE') || fUpper.includes('INFORMATION')) deptCode = 'ISE';
    else if (fUpper.includes('ME') || fUpper.includes('MECHANICAL')) deptCode = 'ME';
    else if (fUpper.includes('CV') || fUpper.includes('CIVIL')) deptCode = 'CV';
    else if (fUpper.includes('EEE') || fUpper.includes('ELECTRICAL')) deptCode = 'EEE';
  }

  const isPg = code.startsWith('22P') || String(footerLeft || '').toLowerCase().includes('pg') || String(footerLeft || '').toLowerCase().includes('m.tech');
  const degree = isPg ? 'M. Tech.' : 'B. E.';

  const now = new Date();
  const curYr = now.getFullYear();
  const startYr = now.getMonth() >= 5 ? curYr : curYr - 1;
  let ay = `${startYr}-${String(startYr + 1).slice(2)}`;
  if (course?.academicYear && /20\d{2}/.test(course.academicYear)) {
    const yr = parseInt(course.academicYear.match(/20\d{2}/)[0], 10);
    ay = `${yr}-${String(yr + 1).slice(2)}`;
  }

  return `${yearRoman} Year ${degree} (${deptCode}): ${ay}`;
}

// ---------------------------------------------------------------------------
// Clean trailing mapping numbers from co.text if accidentally merged into description
// (fixes the exact issue shown in user Image 2)
// ---------------------------------------------------------------------------
export function cleanCoTextAndMappings(co) {
  let text = String(co.text || '').trim();
  let sub = co.substantial || '';
  let mod = co.moderate || '';
  let sli = co.slight || '';

  const mapMatch = text.match(/^(.*?)\s+((?:[0-9, ]+)|-)\s+((?:[0-9, ]+)|-)\s+((?:[0-9, ]+)|-)\s*$/);
  if (mapMatch) {
    text = mapMatch[1].trim();
    if (!sub || sub === '-') sub = mapMatch[2].trim();
    if (!mod || mod === '-') mod = mapMatch[3].trim();
    if (!sli || sli === '-') sli = mapMatch[4].trim();
  }

  return { ...co, text, substantial: sub, moderate: mod, slight: sli };
}

// ---------------------------------------------------------------------------
// Clean unit display text: strips duplicated title prefixes and unit headings
// ---------------------------------------------------------------------------
export function cleanUnitDisplayText(rawTitle, rawContent) {
  let content = String(rawContent || '').trim();
  const rawTitleStr = String(rawTitle || '').trim();
  const isPlaceholderTitle = !rawTitleStr || /^unit\s*title$/i.test(rawTitleStr) || /^unit\s*[-–:]?\s*[ivx\d]+$/i.test(rawTitleStr);
  const title = isPlaceholderTitle ? '' : rawTitleStr;

  // Strip accidental "Unit title" placeholder if present in content
  content = content.replace(/^Unit\s*title\s*:?\s*/i, '').trim();

  // Strip duplicate "Unit - I" or "Unit I" if accidentally present in content
  content = content.replace(/^(?:Unit\s*[-–:]?\s*[IVX\d]+\b\s*[:.-]?\s*)+/i, '').trim();

  // Collapse repeated duplicate phrases at start (e.g. "Verification and Validation Verification and Validation: ")
  content = content.replace(/^([A-Za-z0-9 ,/&\-]{4,60})\s*:\s*\1\s*:\s*/i, '$1: ');
  content = content.replace(/^([A-Za-z0-9 ,/&\-]{4,60})\s+\1\s*:\s*/i, '$1: ');

  if (title) {
    const escapedTitle = title.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    // Remove repeated title prefixes at the start of content
    const prefixRegex = new RegExp(`^(?:${escapedTitle}\\s*[:.-]?\\s*)+`, 'i');
    content = content.replace(prefixRegex, '').trim();

    // If title has multiple parts e.g. "System models, Software Design and Development..."
    const firstPart = title.split(/[,;&]/)[0].trim();
    if (firstPart && firstPart.length >= 4) {
      const escapedFirst = firstPart.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
      const firstRegex = new RegExp(`^(?:${escapedFirst}\\s*[:.-]?\\s*)+`, 'i');
      content = content.replace(firstRegex, `${firstPart}: `).trim();
    }

    // If content already starts with the title or a colon heading, don't prepend again
    const hasColonHeading = /^[A-Za-z0-9 ,/&\-]{3,60}:\s*/.test(content);
    if (!hasColonHeading && !content.toLowerCase().startsWith(title.toLowerCase())) {
      content = `${title}: ${content}`;
    }
  }

  return content;
}

// ---------------------------------------------------------------------------
// Bold initial action verb(s) for Outcome descriptions (as shown in reference Image 3)
// ---------------------------------------------------------------------------
export function formatOutcomeText(text) {
  if (!text) return '';
  const str = String(text).trim();

  // If already has markdown bold
  if (str.includes('**')) {
    return str;
  }

  // Multi-word action phrases e.g. "Verify and validate", "Prepare and manage"
  const multiWordMatch = str.match(
    /^(verify\s+and\s+validate|prepare\s+and\s+manage|identify\s+and\s+apply|design\s+and\s+implement|design\s+and\s+develop|analyze\s+and\s+implement|analyse\s+and\s+implement)\b/i
  );
  if (multiWordMatch) {
    const verb = str.slice(0, multiWordMatch[0].length);
    const rest = str.slice(multiWordMatch[0].length);
    return `**${verb}**${rest}`;
  }

  // Single action verb at start
  const singleVerbMatch = str.match(
    /^(explain|identify|prepare|develop|verify|manage|analyse|analyze|apply|evaluate|create|formulate|demonstrate|understand|solve|describe)\b/i
  );
  if (singleVerbMatch) {
    const verb = singleVerbMatch[1];
    const rest = str.slice(verb.length);
    return `**${verb}**${rest}`;
  }

  return str;
}

// ---------------------------------------------------------------------------
// Main Document Renderer:
// - Header: double rule with centered DOUBLE-OUTLINE pill (Image 1 bottom)
// - Semester: centered "V Semester" (Image 3)
// - Title banner: cyan #00b0f0 with 3 columns, solid black border (Image 3)
// - Contact Hours: right-aligned underneath banner (Image 3)
// - COs: single-line non-wrapping "CO-1", action verbs bolded, proper mapping columns (Image 3)
// - Footer: double rule with LEFT-ALIGNED pill "III Year B. E. (CSE): 2026-27" (Image 1 top)
// - Font scaling: all elements scale dynamically when toolbar font size changes
// ---------------------------------------------------------------------------
export default function SyllabusDocument({
  course,
  schemeId,
  footerLeft = '',
  pageNumber,
  editable = false,
  onCourseChange,
  formatting = BOS_DEFAULT_FORMATTING,
  isLastCourse = false,
}) {
  if (!course) return null;

  const is2026 = isScheme2026(schemeId || course.schemeId || course.scheme);
  const ltpsl2026 = is2026 ? parseLtpsl2026(course) : null;

  const change = (updater) => onCourseChange && onCourseChange(updater);
  const set = (patch) => change((c) => ({ ...c, ...patch }));
  const setCo = (i, field, value) =>
    change((c) => {
      let nextVal = value;
      if (is2026 && ['substantial', 'moderate', 'slight'].includes(field)) {
        nextVal = sanitizePoInput2026(value).cleaned;
      }
      const cos = c.cos.map((co, idx) => (idx === i ? { ...co, [field]: nextVal } : co));
      return {
        ...c,
        cos,
        poPsoMapping: is2026 ? calculatePoAverages2026(cos) : calculatePoPsoAverages(cos),
      };
    });
  const setUnit = (i, field, value) =>
    change((c) => ({ ...c, units: c.units.map((u, idx) => (idx === i ? { ...u, [field]: value } : u)) }));
  const setItem = (key, i, value) =>
    change((c) => ({ ...c, [key]: (c[key] || []).map((x, idx) => (idx === i ? value : x)) }));

  const clos = editable ? course.clos || [] : (course.clos || []).filter(Boolean);
  const refs = editable ? course.references || [] : (course.references || []).filter(Boolean);

  const activeFontSize = formatting?.fontSize || BOS_DEFAULT_FORMATTING.fontSize;
  const activeFontFamily = formatting?.fontFamily || BOS_DEFAULT_FORMATTING.fontFamily;
  const activeAlignment = formatting?.alignment || BOS_DEFAULT_FORMATTING.alignment;
  const activeLineSpacing = formatting?.lineSpacing || BOS_DEFAULT_FORMATTING.lineSpacing;
  const isBold = Boolean(formatting?.isBold);

  const bodyStyle = {
    textAlign: activeAlignment,
    lineHeight: activeLineSpacing,
    fontSize: 'inherit',
    fontWeight: isBold ? 'bold' : 'normal',
  };

  // Prepare CTA data
  let ctaIntro = course.ctaIntro;
  let ctaList = course.ctaList;
  let ctaNotes = course.ctaNotes;

  if ((!ctaList || ctaList.length === 0) && course.ctaAssignments) {
    const rawLines = String(course.ctaAssignments).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsedList = [];
    const introLines = [];
    const notesLines = [];
    let state = 'intro';

    rawLines.forEach((l) => {
      const numMatch = l.match(/^\d+[\)\.]\s*(.+)/);
      if (numMatch) {
        state = 'list';
        parsedList.push(numMatch[1].trim());
      } else if (state === 'intro') {
        introLines.push(l);
      } else {
        notesLines.push(l);
      }
    });
    if (!ctaIntro && introLines.length) ctaIntro = introLines.join(' ');
    if ((!ctaList || ctaList.length === 0) && parsedList.length) ctaList = parsedList;
    if (!ctaNotes && notesLines.length) ctaNotes = notesLines.join('\n\n');
  }

  const hasCta = Boolean(course.ctaAssignments || (ctaList && ctaList.length > 0) || ctaIntro);
  const isCta = hasCta || /cta|assignment/i.test(course.evaluationScheme || '');

  const syncCtaDocument = (newIntro, newList, newNotes) => {
    const parts = [];
    if (newIntro && newIntro.trim()) parts.push(newIntro.trim());
    if (newList && newList.length) {
      const listFormatted = newList
        .filter((item) => item && item.trim())
        .map((item, i) => `${i + 1}) ${item}`)
        .join('\n');
      if (listFormatted) parts.push(listFormatted);
    }
    if (newNotes && newNotes.trim()) parts.push(newNotes.trim());
    set({
      ctaIntro: newIntro,
      ctaList: newList,
      ctaNotes: newNotes,
      ctaAssignments: parts.join('\n\n'),
    });
  };

  const handleCtaIntroChange = (val) => syncCtaDocument(val, ctaList, ctaNotes);
  const handleCtaItemChange = (idx, val) => {
    const nextList = (ctaList || []).map((x, i) => (i === idx ? val : x));
    syncCtaDocument(ctaIntro, nextList, ctaNotes);
  };
  const handleCtaNoteParaChange = (pIdx, val) => {
    const paras = (ctaNotes || '').split(/\n\s*\n/);
    paras[pIdx] = val;
    syncCtaDocument(ctaIntro, ctaList, paras.join('\n\n'));
  };

  // Page numbers logic (defaults to Attachment 2 starting at 12 or 1, incrementing sequentially)
  const rawPageNum = course.pageNumber || pageNumber || '1';
  const startPageNum = parseInt(rawPageNum, 10) || 1;

  const pageNum1 = course.pageNumber1 || startPageNum;
  const pageNum2 = course.pageNumber2 || (startPageNum + 1);
  const pageNum3 = course.pageNumber3 || (startPageNum + 2);

  const coCount = (course.cos || []).length;
  const totalCoTextLength = (course.cos || []).reduce(
    (sum, co) => sum + (co.text || '').length,
    0
  );

  // Official SDMCET BoS syllabus document placement (exact Attachment 2 Page 12 & 13):
  // - For courses with <= 5 COs (e.g. 22UECC500 in user Image 2): Pre-requisites is placed on Page 1
  //   directly under the PO/PSO mapping table so that available space is utilized continuously without empty gaps.
  // - For courses with 6+ COs or long descriptions (e.g. 22UCSC500 with 7 long COs, matching Page 12 & 13 of the
  //   official reference PDF): Pre-requisites is placed at the top of Page 2, so that Page 1 never overflows.
  const autoPrereqOnPage1 = coCount <= 5 || (coCount <= 6 && totalCoTextLength <= 380);
  const prereqOnPage1 = course.prereqPlacement && course.prereqPlacement !== 'auto'
    ? course.prereqPlacement === 'page1'
    : autoPrereqOnPage1;

  const hasUnits = Boolean(course.units && course.units.length > 0);
  const hasPractical = Boolean(course.practicalList && course.practicalList.length > 0);
  const hasProject = Boolean(
    (course.conductionList && course.conductionList.length > 0) ||
    (course.assessmentParameters && course.assessmentParameters.length > 0)
  );
  const hasNonUnit = Boolean(course.nonUnitContents && course.nonUnitContents.length > 0);

  // Labs (practical courses without theory units and without project guidelines) fit entirely on Page 2,
  // matching official reference PDF (e.g. 22UCSL503 on Pages 19-20).
  const isLabCourse = (hasPractical || (course.code && String(course.code).toUpperCase().includes('L'))) && !hasUnits && !hasProject;

  const totalContentLength =
    (course.units || []).reduce((s, u) => s + (u.content || '').length + (u.title || '').length, 0) +
    (course.practicalList || []).reduce((s, p) => s + (p || '').length, 0) +
    (course.conductionList || []).reduce((s, g) => s + (g || '').length, 0) +
    (course.generalInstructions || []).reduce((s, i) => s + (i || '').length, 0);

  const isHeavyContent =
    (course.units || []).length >= 3 ||
    hasProject ||
    totalContentLength > 550;

  const hasPage3Content = Boolean(
    (refs && refs.length > 0) ||
    (course.webResources && course.webResources.length > 0) ||
    (course.evaluationProcedures && course.evaluationProcedures.length > 0) ||
    (course.assessmentParameters && course.assessmentParameters.length > 0) ||
    course.ctaAssignments ||
    (ctaList && ctaList.length > 0) ||
    course.evaluationScheme
  );
  const hasPage3 = !isLabCourse && (
    hasProject ||
    (hasUnits && isHeavyContent && hasPage3Content) ||
    (hasNonUnit && totalContentLength > 600 && hasPage3Content)
  );
  const totalPages = hasPage3 ? 3 : (hasUnits || hasPractical || hasProject || hasNonUnit || hasPage3Content ? 2 : 1);

  // Render Top Header: Full-width double rule with centered DOUBLE-OUTLINE capsule (exact Image 1 bottom / Attachment 2)
  const renderHeader = () => (
    <div className="relative flex items-center justify-center my-2 mb-4 shrink-0">
      <div className="absolute inset-0 flex items-center pointer-events-none" aria-hidden="true">
        <div className="w-full border-t-[3px] border-double border-black" />
      </div>
      {/* Outer pill capsule */}
      <div className="relative bg-white p-[2.5px] border border-black rounded-full">
        {/* Inner pill capsule */}
        <div
          className="px-8 py-0.5 border border-black rounded-full font-bold text-center tracking-wider text-black bg-white"
          style={{ fontSize: '1em', fontFamily: activeFontFamily }}
        >
          SDMCET: Syllabus
        </div>
      </div>
    </div>
  );

  // Render Bottom Footer: Left pill, double line, right single page number (exact Image 2 / Attachment 2)
  const renderFooter = (pgNumber, fieldName = 'pageNumber') => (
    <div className="sdmcet-page-footer flex items-center mt-auto pt-3 w-full text-black shrink-0">
      {/* Left short double line segment before capsule */}
      <div className="w-8 border-t-[3px] border-double border-black shrink-0" />

      {/* Left-aligned pill capsule with exact middle alignment */}
      <div
        className="bg-white px-6 py-0.5 border border-black rounded-full font-bold shrink-0 text-black leading-tight flex items-center justify-center"
        style={{
          fontSize: '0.85em',
          fontFamily: '"Century Gothic", Arial, sans-serif',
        }}
      >
        {formatBoSFooterLeft(footerLeft, course, schemeId)}
      </div>

      {/* Right long double line segment running to the page number */}
      <div className="flex-1 border-t-[3px] border-double border-black" />

      {/* Page number on the far right */}
      <div
        className="pl-4 font-normal shrink-0 text-black leading-tight"
        style={{
          fontSize: '0.9em',
          fontFamily: 'Arial, sans-serif',
        }}
      >
        <Ed
          editable={editable}
          value={pgNumber}
          placeholder={String(pgNumber)}
          numeric
          onCommit={(v) => {
            const num = parseInt(v, 10);
            if (Number.isNaN(num)) return;
            if (fieldName === 'pageNumber') {
              set({ pageNumber: num, pageNumber1: num });
            } else {
              set({ [fieldName]: num });
            }
          }}
        />
      </div>
    </div>
  );

  // Render CLOs
  const renderCLOs = () => {
    if (!clos.length) {
      if (!editable) return null;
      return (
        <div className="mb-3" style={bodyStyle}>
          <strong className="font-bold">Course Learning Objectives (CLOs): </strong>
          <span className="text-slate-400 italic">No CLOs entered.</span>
        </div>
      );
    }

    const hasIntro = clos.length > 1 && /:\s*$/.test(clos[0]);
    const intro = hasIntro ? clos[0] : null;
    const items = hasIntro ? clos.slice(1) : clos;

    if (clos.length === 1 && !hasIntro) {
      return (
        <div className="mb-3" style={bodyStyle}>
          <strong className="font-bold">Course Learning Objectives (CLOs): </strong>
          <Ed
            editable={editable}
            value={clos[0]}
            placeholder="Course learning objective"
            onCommit={(v) => setItem('clos', 0, v)}
          />
        </div>
      );
    }

    return (
      <div className="mb-3" style={bodyStyle}>
        <div className="font-bold mb-1">Course Learning Objectives (CLOs):</div>
        {intro && (
          <p className="mb-1">
            <Ed
              editable={editable}
              value={intro}
              placeholder="Introduction line"
              onCommit={(v) => setItem('clos', 0, v)}
            />
          </p>
        )}
        <ul className="list-disc pl-5 space-y-0.5">
          {items.map((clo, idx) => {
            const actualIdx = hasIntro ? idx + 1 : idx;
            return (
              <li key={actualIdx}>
                <Ed
                  editable={editable}
                  value={String(clo).replace(/^[•\-\*]\s*/, '')}
                  placeholder="Course learning objective"
                  onCommit={(v) => setItem('clos', actualIdx, v)}
                />
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  // Render COs Table
  const renderCOsTable = () => (
    <div className="sdmcet-co-table mb-3">
      <div className="font-bold mb-1" style={{ fontSize: '1em' }}>
        Course Outcomes (COs):
      </div>
      <table className="w-full border-collapse border border-black text-left" style={{ fontSize: '0.95em' }}>
        <thead>
          <tr className="bg-[#c6d9f1] font-bold">
            <th colSpan="2" rowSpan="2" className="border border-black p-1.5 align-middle text-left w-7/12 font-bold">
              Description of the Course Outcome:
              <br />
              <span className="font-normal italic">At the end of the course the student will be able to:</span>
            </th>
            <th colSpan="3" className="border border-black p-1 text-center w-5/12 font-bold">
              {is2026 ? 'Mapping to POs(1-11)' : 'Mapping to POs(1-12)/ PSOs (13-15)'}
            </th>
          </tr>
          <tr className="bg-[#c6d9f1] text-center font-bold" style={{ fontSize: '0.88em' }}>
            <th className="border border-black p-1 w-[16%]">Substantial Level (3)</th>
            <th className="border border-black p-1 w-[16%]">Moderate Level (2)</th>
            <th className="border border-black p-1 w-[14%]">Slight Level (1)</th>
          </tr>
        </thead>
        <tbody>
          {course.cos?.map((rawCo, idx) => {
            const co = cleanCoTextAndMappings(rawCo);
            const coIdLabel = String(co.id || `CO-${idx + 1}`).replace(/\s+/g, '');

            return (
              <tr key={idx} className="align-top">
                <td className="border border-black p-1.5 text-center font-bold align-top whitespace-nowrap w-16 min-w-[55px]">
                  <Ed
                    editable={editable}
                    value={coIdLabel}
                    placeholder="CO-#"
                    onCommit={(v) => setCo(idx, 'id', v)}
                  />
                </td>
                <td className="border border-black p-1.5 align-top text-justify leading-snug" style={bodyStyle}>
                  <Ed
                    editable={editable}
                    richText
                    value={formatOutcomeText(co.text)}
                    fallback="—"
                    rich
                    placeholder="Course outcome"
                    onCommit={(v) => setCo(idx, 'text', v)}
                  />
                </td>
                {['substantial', 'moderate', 'slight'].map((level) => (
                  <td key={level} className="border border-black p-1 text-center font-mono align-middle">
                    <Ed
                      editable={editable}
                      value={co[level]}
                      fallback="-"
                      placeholder="-"
                      onCommit={(v) => setCo(idx, level, v)}
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  // Render PO/PSO Mapping Table
  const renderPoPsoTable = () => {
    const colCount = is2026 ? SCHEME_2026_CONFIG.poCount : 15;
    const computedMap2026 = is2026 ? calculatePoAverages2026(course.cos || []) : null;
    return (
      <div className="sdmcet-popso-table mb-2 overflow-x-auto">
        <table className="w-full border-collapse border border-black text-center" style={{ fontSize: '0.88em' }}>
          <thead>
            <tr className="bg-[#c6d9f1] font-bold">
              <th className="border border-black p-1">{is2026 ? 'POs' : 'POs/ PSOs'}</th>
              {[...Array(colCount)].map((_, i) => (
                <th key={i + 1} className="border border-black p-1 w-6">
                  {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-black p-1 font-bold bg-[#c6d9f1]">
                Mapping Level
              </td>
              {[...Array(colCount)].map((_, i) => (
                <td key={i + 1} className="border border-black p-1 font-mono bg-white">
                  {is2026
                    ? course.poPsoMapping?.[i + 1] ?? computedMap2026?.[i + 1] ?? '-'
                    : course.poPsoMapping?.[i + 1] || '-'}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    );
  };

  // Render Pre-requisites
  const renderPrerequisites = (extraClass = 'mb-4') => {
    if (!course.prerequisites && !course.suggestedPlatforms && !editable) return null;
    return (
      <div className={extraClass} style={bodyStyle}>
        <div>
          <strong className="font-bold">Pre-requisites: </strong>
          <Ed
            editable={editable}
            richText
            multiline
            value={course.prerequisites}
            fallback="None"
            placeholder="e.g. Knowledge of any programming language (or None)"
            onCommit={(v) => set({ prerequisites: v })}
          />
        </div>
      </div>
    );
  };

  // Render Suggested Platforms (Image 2)
  const renderPlatforms = (extraClass = 'mb-4') => {
    if (!course.suggestedPlatforms && !editable) return null;
    return (
      <div className={extraClass} style={bodyStyle}>
        <div>
          <strong className="font-bold">Suggested Platforms: </strong>
          <Ed
            editable={editable}
            richText
            value={course.suggestedPlatforms}
            placeholder="e.g. Python IDLE, Jupyter notebooks"
            onCommit={(v) => set({ suggestedPlatforms: v })}
          />
        </div>
      </div>
    );
  };

  // Render Conduction of Practical Sessions (Image 2)
  const renderPracticalSessions = () => {
    if (!course.practicalList || course.practicalList.length === 0) return null;
    const isIntegrated2026 = is2026 && hasUnits;
    return (
      <div className="mb-4" style={bodyStyle}>
        <div className="font-bold mb-1">
          {isIntegrated2026 ? 'List of Laboratory Experiments:' : 'Conduction of Practical Sessions:'}
        </div>
        {course.practicalIntro && (
          <div className="mb-2 text-justify">
            <Ed
              editable={editable}
              richText
              multiline
              value={course.practicalIntro}
              onCommit={(v) => set({ practicalIntro: v })}
            />
          </div>
        )}
        <div className="space-y-1.5 pl-1">
          {course.practicalList.map((item, idx) => (
            <div key={idx} className="flex items-start text-justify">
              <span className="font-bold w-6 shrink-0">{idx + 1})</span>
              <div className="flex-1">
                <Ed
                  editable={editable}
                  richText
                  value={item}
                  onCommit={(v) => {
                    const next = [...course.practicalList];
                    next[idx] = v;
                    set({ practicalList: next });
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render Additional External Web Resources (Image 2)
  const renderWebResources = () => {
    if (!course.webResources || course.webResources.length === 0) return null;
    return (
      <div className="mt-4 mb-4" style={bodyStyle}>
        <div className="font-bold mb-1.5">Additional external web resources:</div>
        <div className="space-y-1.5 pl-1">
          {course.webResources.map((res, idx) => (
            <div key={idx} className="flex items-start">
              <span className="font-bold w-6 shrink-0">{idx + 1})</span>
              <div className="flex-1">
                <Ed
                  editable={editable}
                  richText
                  value={res}
                  onCommit={(v) => {
                    const next = [...course.webResources];
                    next[idx] = v;
                    set({ webResources: next });
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render Guidelines for Conduction (Image 3)
  const renderConductionGuidelines = () => {
    if (!course.conductionList || course.conductionList.length === 0) return null;
    return (
      <div className="mb-4" style={bodyStyle}>
        <div className="font-bold mb-1">Guidelines for conduction:</div>
        {course.conductionIntro && (
          <div className="mb-1.5 text-justify">
            <Ed
              editable={editable}
              richText
              multiline
              value={course.conductionIntro}
              onCommit={(v) => set({ conductionIntro: v })}
            />
          </div>
        )}
        <div className="space-y-1.5">
          {course.conductionList.map((g, idx) => (
            <div key={idx} className="text-justify leading-relaxed">
              <Ed
                editable={editable}
                richText
                multiline
                value={g}
                onCommit={(v) => {
                  const next = [...course.conductionList];
                  next[idx] = v;
                  set({ conductionList: next });
                }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render General Instructions to Students (Image 4)
  const renderGeneralInstructions = () => {
    if (!course.generalInstructions || course.generalInstructions.length === 0) return null;
    return (
      <div className="mb-4" style={bodyStyle}>
        <div className="font-bold mb-1.5">General Instructions to Students:</div>
        <div className="space-y-1.5 pl-1">
          {course.generalInstructions.map((inst, idx) => (
            <div key={idx} className="flex items-start text-justify leading-relaxed">
              <span className="mr-2 font-bold select-none">•</span>
              <div className="flex-1">
                <Ed
                  editable={editable}
                  richText
                  multiline
                  value={inst}
                  onCommit={(v) => {
                    const next = [...course.generalInstructions];
                    next[idx] = v;
                    set({ generalInstructions: next });
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render Evaluation Procedures (Images 4 & 5)
  const renderEvaluationProcedures = () => {
    if (!course.evaluationProcedures || course.evaluationProcedures.length === 0) return null;
    return (
      <div className="mb-4" style={bodyStyle}>
        <div className="font-bold mb-1.5">Evaluation Procedures:</div>
        <div className="space-y-1.5 text-justify leading-relaxed">
          {course.evaluationProcedures.map((proc, idx) => (
            <div key={idx}>
              <Ed
                editable={editable}
                richText
                multiline
                value={proc}
                onCommit={(v) => {
                  const next = [...course.evaluationProcedures];
                  next[idx] = v;
                  set({ evaluationProcedures: next });
                }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render Assessment Parameters Table (Image 5)
  const renderAssessmentParametersTable = () => {
    if (!course.assessmentParameters || course.assessmentParameters.length === 0) return null;
    return (
      <div className="sdmcet-block mb-4" style={bodyStyle}>
        <div className="font-bold mb-1.5 text-justify">
          Marks Weightage and Various parameters for project evaluation for both CIE and SEE level:
        </div>
        <table className="w-full border-collapse border border-black text-xs my-2">
          <thead>
            <tr className="bg-[#c6d9f1] font-bold">
              <th className="border border-black p-1.5 w-14 text-center">Sl. No</th>
              <th className="border border-black p-1.5 text-left">Parameter for assessment</th>
              <th className="border border-black p-1.5 w-16 text-center">Marks</th>
            </tr>
          </thead>
          <tbody>
            {course.assessmentParameters.map((param, idx) => (
              <tr key={idx} className="align-top">
                <td className="border border-black p-1.5 text-center font-bold">
                  {param.slNo || idx + 1}
                </td>
                <td className="border border-black p-1.5 text-justify leading-snug">
                  <Ed
                    editable={editable}
                    richText
                    multiline
                    value={param.parameter}
                    onCommit={(v) => {
                      const next = [...course.assessmentParameters];
                      next[idx] = { ...next[idx], parameter: v };
                      set({ assessmentParameters: next });
                    }}
                  />
                </td>
                <td className="border border-black p-1.5 text-center font-bold font-mono">
                  <Ed
                    editable={editable}
                    value={param.marks}
                    onCommit={(v) => {
                      const next = [...course.assessmentParameters];
                      next[idx] = { ...next[idx], marks: v };
                      set({ assessmentParameters: next });
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  // Render Project Notes (Image 6)
  const renderProjectNotes = () => {
    if (!course.projectNotes || course.projectNotes.length === 0) return null;
    return (
      <div className="mb-4" style={bodyStyle}>
        <div className="font-bold mb-1">Note:</div>
        <div className="space-y-1.5 text-justify leading-relaxed">
          {course.projectNotes.map((note, idx) => (
            <div key={idx}>
              <Ed
                editable={editable}
                richText
                multiline
                value={note}
                onCommit={(v) => {
                  const next = [...course.projectNotes];
                  next[idx] = v;
                  set({ projectNotes: next });
                }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render Non-Unit Modular Contents (Image 7)
  const renderNonUnitContents = () => {
    if (!course.nonUnitContents || course.nonUnitContents.length === 0) return null;
    return (
      <div className="mb-4" style={bodyStyle}>
        <div className="font-bold mb-1.5">Contents:</div>
        <div className="space-y-2.5">
          {course.nonUnitContents.map((item, idx) => (
            <div key={idx} className="flex items-start justify-between gap-4 text-justify leading-relaxed">
              <div className="flex-1">
                <Ed
                  editable={editable}
                  richText
                  multiline
                  value={item.content || item.text || item}
                  onCommit={(v) => {
                    const next = [...course.nonUnitContents];
                    next[idx] = { ...next[idx], content: v };
                    set({ nonUnitContents: next });
                  }}
                />
              </div>
              {item.hours && (
                <div className="font-bold whitespace-nowrap text-right pt-0.5">
                  {item.hours} Hrs.
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render Course Evaluation Scheme (Image 7)
  const renderEvaluationScheme = () => {
    if (!course.evaluationScheme || hasCta) return null;
    return (
      <div className="mb-4" style={bodyStyle}>
        <div className="font-bold mb-1">Evaluation:</div>
        <div className="text-justify leading-relaxed">
          <Ed
            editable={editable}
            richText
            multiline
            value={course.evaluationScheme}
            onCommit={(v) => set({ evaluationScheme: v })}
          />
        </div>
      </div>
    );
  };

  // Render Units / Contents
  const renderContents = () => (
    <div className="mb-4">
      <div className="font-bold mb-2">Contents:</div>
      <div className="space-y-3">
        {course.units?.map((u, idx) => {
          const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][idx] || idx + 1;
          const defaultUnitLabel = `Unit - ${roman}`;
          const contentText = cleanUnitDisplayText(u.title, u.content);

          return (
            <div key={idx} className="sdmcet-unit-block leading-relaxed">
              <div className="text-center font-bold mb-0.5">
                <Ed
                  editable={editable}
                  value={u.unit || defaultUnitLabel}
                  placeholder="Unit"
                  onCommit={(v) => setUnit(idx, 'unit', v)}
                />
              </div>
              <div style={bodyStyle}>
                <Ed
                  editable={editable}
                  richText
                  multiline
                  value={contentText}
                  fallback="—"
                  placeholder="Topics covered in this unit"
                  onCommit={(v) => setUnit(idx, 'content', v)}
                />
              </div>
              <div className="flex justify-end font-bold text-right mt-0.5 text-black">
                <div>
                  <Ed
                    editable={editable}
                    value={u.hours}
                    numeric
                    placeholder="0"
                    onCommit={(v) => setUnit(idx, 'hours', v)}
                  />{' '}
                  Hrs
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  // Render Reference Books
  const renderReferenceBooks = () => {
    if ((!refs || refs.length === 0) && !editable) return null;
    return (
      <div className="mb-5">
        <div className="font-bold mb-2">
          {isLabCourse ? 'Reference books:' : 'Reference Books:'}
        </div>
        <div className="space-y-1.5" style={bodyStyle}>
          {refs.map((ref, idx) => {
            const cleanRef = String(ref || '').replace(/^\s*\d+[\)\.]\s*/, '');
            return (
              <div key={idx} className="flex items-start">
                <span className="font-bold w-6 shrink-0">{idx + 1})</span>
                <div className="flex-1">
                  <Ed
                    editable={editable}
                    richText
                    value={cleanRef}
                    placeholder="Author, Title, Publisher, Edition, Year"
                    onCommit={(v) => setItem('references', idx, v)}
                  />
                </div>
              </div>
            );
          })}
          {refs.length === 0 && editable && (
            <div className="text-slate-400 italic">No reference books entered yet.</div>
          )}
        </div>
      </div>
    );
  };

  // Render CTA Assessment
  const renderCtaAssessment = () => {
    if (!hasCta && !course.evaluationScheme) return null;
    return (
      <div className="mt-5 space-y-3" style={bodyStyle}>
        <div className="font-bold">
          {isCta ? 'Suggested Assignments for CTA assessment:' : 'Assessment and Evaluation Pattern:'}
        </div>

        {ctaIntro && (
          <p className="leading-relaxed">
            <Ed
              editable={editable}
              richText
              value={ctaIntro}
              placeholder="Following are the list of assignments to be used for CTA assessment..."
              onCommit={(v) => handleCtaIntroChange(v)}
            />
          </p>
        )}

        {ctaList && ctaList.length > 0 && (
          <div className="space-y-1.5 pl-4">
            {ctaList.map((item, idx) => (
              <div key={idx} className="flex items-start">
                <span className="font-normal w-7 shrink-0">{idx + 1})</span>
                <div className="flex-1">
                  <Ed
                    editable={editable}
                    richText
                    value={item}
                    placeholder={`Assignment ${idx + 1}`}
                    onCommit={(v) => handleCtaItemChange(idx, v)}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {ctaNotes && (
          <div className="space-y-2.5 mt-2">
            {ctaNotes.split(/\n\s*\n/).map((para, pIdx) => (
              <p key={pIdx} className="leading-relaxed">
                <Ed
                  editable={editable}
                  richText
                  value={para}
                  placeholder="Guidelines / evaluation parameters"
                  onCommit={(v) => handleCtaNoteParaChange(pIdx, v)}
                />
              </p>
            ))}
          </div>
        )}

        {!hasCta && course.evaluationScheme && (
          <Ed
            editable={editable}
            value={course.evaluationScheme}
            multiline
            as="div"
            className="leading-relaxed"
            placeholder="Assessment and evaluation pattern"
            onCommit={(v) => set({ evaluationScheme: v })}
          />
        )}
      </div>
    );
  };

  const pageContainerStyle = {
    fontFamily: activeFontFamily,
    fontSize: activeFontSize,
    lineHeight: activeLineSpacing,
    textAlign: activeAlignment,
    fontWeight: isBold ? 'bold' : 'normal',
    color: '#000000',
  };

  return (
    <div className="sdmcet-pages-container space-y-8">
      {/* ----------------- PAGE 1: Course Overview & Outcomes (exact Attachment 2 Page 12) ----------------- */}
      <div className="no-print flex flex-wrap items-center justify-between text-xs text-slate-400 font-bold uppercase tracking-wider mb-2 gap-2">
        <span>Page 1 of {totalPages} — Course Overview & Outcomes</span>
        <div className="flex items-center gap-1.5 normal-case font-normal text-slate-300">
          <span className="text-[11px] text-slate-400">Pre-requisites:</span>
          <button
            type="button"
            onClick={() => set({ prereqPlacement: 'auto' })}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${!course.prereqPlacement || course.prereqPlacement === 'auto'
                ? 'bg-orange-500 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            title="Auto placement: Page 1 for short courses (<=5 COs), Page 2 for 6+ COs (BoS Standard)"
          >
            Auto ({autoPrereqOnPage1 ? 'Page 1' : 'Page 2'})
          </button>
          <button
            type="button"
            onClick={() => set({ prereqPlacement: 'page1' })}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${course.prereqPlacement === 'page1'
                ? 'bg-orange-500 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            title="Force Pre-requisites on Page 1 (Continuous flow)"
          >
            Page 1
          </button>
          <button
            type="button"
            onClick={() => set({ prereqPlacement: 'page2' })}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${course.prereqPlacement === 'page2'
                ? 'bg-orange-500 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            title="Force Pre-requisites on Page 2 (Top of Contents)"
          >
            Page 2
          </button>
        </div>
      </div>
      <div
        className="sdmcet-page sdmcet-doc-font"
        style={pageContainerStyle}
      >
        {renderHeader()}
        <div className="sdmcet-page-body flex-1">
          {/* Semester Header (exact Image 3 / Attachment 2) */}
          <div className="text-center font-bold mb-2" style={{ fontSize: '1em' }}>
            <Ed
              editable={editable}
              value={formatSemester(course.semester, course, schemeId)}
              placeholder="Semester"
              onCommit={(v) => set({ semester: v })}
            />
          </div>

          {/* Course Banner: Cyan #00b0f0 seamless bar with NO internal partition lines */}
          <table className="w-full border-collapse border border-black mb-1">
            <tbody>
              <tr className="bg-[#00b0f0] text-black font-bold" style={{ fontSize: '1em' }}>
                <td className="p-2 border-none font-bold w-[22%] text-left">
                  <Ed
                    editable={editable}
                    value={course.code}
                    fallback="COURSE CODE"
                    placeholder="COURSE CODE"
                    onCommit={(v) => set({ code: String(v).toUpperCase() })}
                  />
                </td>
                <td className="p-2 border-none text-center w-[56%] font-bold">
                  <Ed
                    editable={editable}
                    value={course.title}
                    fallback="COURSE TITLE"
                    placeholder="COURSE TITLE"
                    onCommit={(v) => set({ title: v })}
                  />
                </td>
                <td className="p-2 border-none text-right w-[22%] font-bold">
                  {is2026 ? (
                    <>
                      <Ed
                        editable={editable}
                        value={ltpsl2026.parenLtpsl}
                        placeholder="(L-T-P-SL)"
                        onCommit={(v) => {
                          const p = parseLtpsl2026({ ltpsl: v });
                          set({
                            schemeId: '2026',
                            lectureHours: p.l,
                            tutorialHours: p.t,
                            practicalHours: p.p,
                            selfLearningHours: p.sl,
                            totalHours: p.total,
                            ltpsl: p.ltpsl,
                            ltp: p.parenLtpsl,
                            contactHours: p.total,
                          });
                        }}
                      />{' '}
                      <Ed
                        editable={editable}
                        value={course.credits}
                        numeric
                        placeholder="0"
                        onCommit={(v) => set({ credits: v })}
                      />
                    </>
                  ) : (
                    <>
                      <Ed editable={editable} value={course.ltp} placeholder="(L-T-P)" onCommit={(v) => set({ ltp: v })} />{' '}
                      <Ed
                        editable={editable}
                        value={course.credits}
                        numeric
                        placeholder="0"
                        onCommit={(v) => set({ credits: v })}
                      />
                    </>
                  )}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Contact / Total Hours directly underneath the banner on the right */}
          <div className="text-right font-bold mt-1 mb-2" style={{ fontSize: '1em' }}>
            {is2026 ? (
              <>
                Total Hours:{' '}
                <Ed
                  editable={editable}
                  value={ltpsl2026.total}
                  numeric
                  placeholder="0"
                  onCommit={(v) => set({ totalHours: Number(v) || 0, contactHours: Number(v) || 0 })}
                />
              </>
            ) : (
              <>
                Contact Hours:{' '}
                <Ed
                  editable={editable}
                  value={course.contactHours || 0}
                  numeric
                  placeholder="0"
                  onCommit={(v) => set({ contactHours: v })}
                />
              </>
            )}
          </div>

          {/* Course Learning Objectives (CLOs) */}
          {renderCLOs()}

          {/* Course Outcomes (COs) Table */}
          {renderCOsTable()}

          {/* PO/PSO Averages Mapping Table */}
          {renderPoPsoTable()}

          {/* Continuous flow: Pre-requisites & Platforms flow onto Page 1 if space is available (exact Image 1 / Page 15) */}
          {prereqOnPage1 && (
            <div className="mt-3">
              {renderPrerequisites('mb-2')}
              {renderPlatforms('mb-2')}
            </div>
          )}
        </div>
        {renderFooter(pageNum1, 'pageNumber')}
      </div>

      {/* ----------------- PAGE 2: Pre-requisites & Contents (exact Attachment 2 Page 13) ----------------- */}
      <div className="no-print text-center text-xs text-slate-400 font-bold uppercase tracking-wider mb-2 mt-8">
        Page 2 of {totalPages} — Pre-requisites & Contents
      </div>
      <div
        className={`sdmcet-page sdmcet-doc-font ${(!hasPage3 && isLastCourse) ? 'sdmcet-page-last' : ''}`}
        style={{
          ...pageContainerStyle,
          ...((!hasPage3 && isLastCourse) ? { pageBreakAfter: 'avoid', breakAfter: 'avoid' } : {})
        }}
      >
        {renderHeader()}
        <div className="sdmcet-page-body flex-1">
          {/* Pre-requisites & Platforms: rendered on Page 2 only if Page 1 was full (> 9 COs) */}
          {!prereqOnPage1 && renderPrerequisites()}
          {!prereqOnPage1 && renderPlatforms()}

          {/* In 2026 integrated courses (Units + Lab experiments), Contents come before practical list */}
          {is2026 && hasUnits && hasPractical ? (
            <>
              {renderContents()}
              {renderPracticalSessions()}
            </>
          ) : (
            <>
              {/* Practical Sessions (Image 2) */}
              {renderPracticalSessions()}

              {/* Unit-wise Contents */}
              {renderContents()}
            </>
          )}

          {/* Guidelines for Conduction (Image 3) */}
          {renderConductionGuidelines()}

          {/* General Instructions to Students (Image 4) */}
          {renderGeneralInstructions()}

          {/* Modular / Non-Unit Contents (Image 7) */}
          {renderNonUnitContents()}

          {/* If there is no separate Page 3 needed (e.g. lab module with no CTA), render them here */}
          {!hasPage3 && (
            <>
              {renderEvaluationProcedures()}
              {renderAssessmentParametersTable()}
              {renderProjectNotes()}
              {renderEvaluationScheme()}
              {renderReferenceBooks()}
              {renderWebResources()}
              {renderCtaAssessment()}
            </>
          )}
        </div>
        {renderFooter(pageNum2, 'pageNumber2')}
      </div>

      {/* ----------------- PAGE 3: Reference Books & CTA Assessment (exact Attachment 2 Page 14) ----------------- */}
      {hasPage3 && (
        <>
          <div className="no-print text-center text-xs text-slate-400 font-bold uppercase tracking-wider mb-2 mt-8">
            Page 3 of {totalPages} — Reference Books & Project / CTA Details
          </div>
          <div
            className={`sdmcet-page sdmcet-doc-font ${isLastCourse ? 'sdmcet-page-last' : ''}`}
            style={{
              ...pageContainerStyle,
              ...(isLastCourse ? { pageBreakAfter: 'avoid', breakAfter: 'avoid' } : { pageBreakAfter: 'always', breakAfter: 'page' })
            }}
          >
            {renderHeader()}
            <div className="sdmcet-page-body flex-1">
              {renderEvaluationProcedures()}
              {renderAssessmentParametersTable()}
              {renderProjectNotes()}
              {renderEvaluationScheme()}
              {renderReferenceBooks()}
              {renderWebResources()}
              {renderCtaAssessment()}
            </div>
            {renderFooter(pageNum3, 'pageNumber3')}
          </div>
        </>
      )}
    </div>
  );
}
