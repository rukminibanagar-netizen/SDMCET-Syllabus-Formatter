import os, glob, re, json

RAW_DIR = r'C:\Users\shreya\.gemini\antigravity\brain\e7f423fa-7596-4ce5-ad5f-b94046b3b241\separated_subjects\raw_txt'
OUT_JSON = 'server/data/all_courses_master.json'

files = sorted(glob.glob(os.path.join(RAW_DIR, '*.txt')))
print(f'Found {len(files)} course text files')

courses = []

for fpath in files:
    with open(fpath, encoding='utf-8') as fp:
        raw = fp.read()

    # Code & Title
    code_m = re.search(r'Course Code\s*:\s*([^\n\r]+)', raw)
    title_m = re.search(r'Course Title\s*:\s*([^\n\r]+)', raw)
    code = code_m.group(1).strip() if code_m else os.path.basename(fpath).split('_')[0]
    title = title_m.group(1).strip() if title_m else ''

    # Semester based on code
    sem = 5 if ('50' in code or '52' in code) else 6

    # Contact Hours
    hrs_m = re.search(r'Contact Hours\s*:\s*(\d+)', raw)
    contactHours = int(hrs_m.group(1)) if hrs_m else 39

    # LTP & Credits
    ltp_m = re.search(r'L-T-P Credits\s*:\s*(\([0-9\-]+\))\s*([0-9Audit]+)', raw)
    if ltp_m:
        ltp = ltp_m.group(1) + ' ' + ltp_m.group(2)
        credits = int(ltp_m.group(2)) if ltp_m.group(2).isdigit() else 0
    else:
        ltp = '(3-0-0) 3'
        credits = 3

    # Category
    cat_m = re.search(r'Category\s*:\s*([^\n\r]+)', raw)
    cat = cat_m.group(1).strip() if cat_m else 'PCC'

    # Prerequisites
    prereq_m = re.search(r'Prerequisites\s*:\s*([^\n\r]+(?:\n[^\n\r]+)*?)(?=\n\n|\nCourse Learning|\nCourse Outcomes|\nContents:)', raw)
    prereq = prereq_m.group(1).strip() if prereq_m else 'None'
    prereq = re.sub(r'^Knowledge of\s*:?\s*', '', prereq, flags=re.I).strip()

    # CLOs
    clo_section = re.search(r'Course Learning Objectives \(CLOs\)\s*\n(.*?)(?=\nCourse Outcomes|\nCO-\d|\nUnit)', raw, re.DOTALL)
    clos = []
    if clo_section:
        for line in clo_section.group(1).strip().split('\n'):
            line = re.sub(r'^[-\s•*]+', '', line).strip()
            if line:
                clos.append(line)
    if not clos:
        clos = ['To provide comprehensive theoretical and practical knowledge in this subject.']

    # COs
    cos = []
    co_lines = re.findall(r'(CO-\d+)\s*:\s*(.+?)(?=\nCO-\d+|\nUnit|\nContents|\nReference|\nSuggested|\nGuidelines|$)', raw, re.DOTALL)
    for coid, body in co_lines:
        body = body.strip()
        # Parse trailing mapping numbers e.g. "1,2,3 - -" or "1,2,3,13,14 - -"
        map_match = re.search(r'^(.*?)\s+([0-9,\s\-]+?)\s+([0-9,\s\-]+?)\s+([0-9,\s\-]+?)$', body)
        if map_match:
            co_text = map_match.group(1).strip()
            sub = map_match.group(2).strip()
            mod = map_match.group(3).strip()
            sli = map_match.group(4).strip()
        else:
            co_text = body
            sub = '-'
            mod = '-'
            sli = '-'
        cos.append({
            'id': coid,
            'text': co_text,
            'substantial': sub if sub else '-',
            'moderate': mod if mod else '-',
            'slight': sli if sli else '-'
        })

    # Units
    units = []
    unit_matches = list(re.finditer(r'Unit\s*[-–:]?\s*([IVX\d]+)\s*:\s*(.*?)(?=\nUnit\s*[-–:]?\s*[IVX\d]+|\nReference Books|\nSuggested Assignments|\nPractical sessions|\nConduction of Practical|\nGuidelines|$)', raw, re.DOTALL))
    for um in unit_matches:
        u_num = um.group(1).strip()
        u_body = um.group(2).strip()
        hrs_match = re.search(r'(\d+)\s*Hrs', u_body)
        hrs = int(hrs_match.group(1)) if hrs_match else 8
        clean_content = re.sub(r'\s*\d+\s*Hrs\.?', '', u_body).strip()
        title_part = ''
        if ':' in clean_content:
            parts = clean_content.split(':', 1)
            title_part = parts[0].strip()
            clean_content = parts[1].strip()

        units.append({
            'unit': f'Unit - {u_num}',
            'title': title_part,
            'content': clean_content,
            'hours': hrs
        })

    # References
    refs = []
    ref_sec = re.search(r'Reference Books\s*\n(.*?)(?=\nSuggested Assignments|\nGuidelines|\nConduction|\nCIE and SEE|$)', raw, re.DOTALL)
    if ref_sec:
        for rline in ref_sec.group(1).strip().split('\n'):
            clean_r = re.sub(r'^\s*\d+[\)\.]\s*', '', rline).strip()
            if clean_r and len(clean_r) > 5:
                refs.append(clean_r)

    # CTA Assignments
    cta_intro = ''
    cta_list = []
    cta_notes = ''
    cta_sec = re.search(r'Suggested Assignments for CTA assessment\s*\n(.*?)(?=\nGuidelines|\nConduction|\nCIE and SEE|$)', raw, re.DOTALL)
    if cta_sec:
        lines = cta_sec.group(1).strip().split('\n')
        state = 'intro'
        intro_lines = []
        notes_lines = []
        for line in lines:
            line_s = line.strip()
            if not line_s:
                continue
            item_m = re.match(r'^\d+[\)\.]\s*(.+)', line_s)
            if item_m:
                state = 'list'
                cta_list.append(item_m.group(1).strip())
            elif state == 'intro':
                intro_lines.append(line_s)
            else:
                notes_lines.append(line_s)
        cta_intro = ' '.join(intro_lines)
        cta_notes = '\n\n'.join(notes_lines)

    # Calculate PO/PSO Mapping level averages
    po_mapping = {}
    for i in range(1, 17):
        po_mapping[str(i)] = '-'
    
    for po in range(1, 17):
        tot = 0
        cnt = 0
        for co in cos:
            for lvl_str, weight in [(co.get('substantial', ''), 3), (co.get('moderate', ''), 2), (co.get('slight', ''), 1)]:
                nums = [int(n) for n in re.findall(r'\b\d+\b', lvl_str)]
                if po in nums:
                    tot += weight
                    cnt += 1
        if cnt > 0:
            po_mapping[str(po)] = f'{tot / cnt:.1f}'

    course_obj = {
        'code': code,
        'title': title,
        'courseCode': code,
        'courseTitle': title,
        'semester': sem,
        'department': 'cse',
        'departmentName': 'Computer Science & Engineering',
        'category': 'ug',
        'scheme': '2022 Scheme',
        'schemeId': '2022',
        'ltp': ltp,
        'credits': credits,
        'contactHours': contactHours,
        'prerequisites': prereq if prereq else 'None',
        'clos': clos,
        'cos': cos,
        'poPsoMapping': po_mapping,
        'units': units,
        'references': refs,
        'ctaIntro': cta_intro,
        'ctaList': cta_list,
        'ctaNotes': cta_notes,
        'ctaAssignments': (cta_intro + '\n\n' + '\n'.join([f'{i+1}) {x}' for i, x in enumerate(cta_list)]) + '\n\n' + cta_notes).strip() if (cta_intro or cta_list) else '',
        'status': 'approved_by_hod'
    }
    courses.append(course_obj)

os.makedirs('server/data', exist_ok=True)
with open(OUT_JSON, 'w', encoding='utf-8') as out_fp:
    json.dump(courses, out_fp, indent=2)

print(f'Successfully generated {OUT_JSON} with {len(courses)} courses!')
