import { courses, partsFor, reportCount, parseMark, calculate, needed, fmt } from './courses.mjs';

const nav = document.querySelector('#courses');
const view = document.querySelector('#course');
const loading = document.querySelector('#loading');
const layout = document.querySelector('#layout');
const picker = document.querySelector('#picker');
const pickerList = document.querySelector('#picker-list');
const pickerError = document.querySelector('#picker-error');
const drafts = new Map();
const saved = new Map();
const scenarios = new Map();
let enrolled = new Set(courses.map(course => course.id));
let current = courses[0];
let saving = false;

const blank = () => ({ grades: {}, detail: false, count: '', attendance: '', target: '' });
const dirty = id => JSON.stringify(drafts.get(id)) !== saved.get(id);
const visible = () => courses.filter(course => enrolled.has(course.id));

window.addEventListener('beforeunload', event => {
  if (visible().some(course => drafts.has(course.id) && dirty(course.id))) {
    event.preventDefault();
    event.returnValue = '';
  }
});

function markField(id, label, hint = '', extra = '') {
  return `<label class="field" for="${id}"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span>
    <input id="${id}" type="text" inputmode="decimal" maxlength="6" autocomplete="off" placeholder="—" ${extra}></label>`;
}

function renderNav() {
  const list = visible();
  nav.innerHTML = list.map(course => `<button type="button" data-course="${course.id}">
    <span class="course-code">${course.id}</span>
    <span class="course-name">${course.name}</span><span class="nav-meta"></span></button>`).join('');
  if (!list.length) {
    current = null;
    return;
  }
  if (!list.includes(current)) current = list[0];
  for (const button of nav.querySelectorAll('button')) {
    if (button.dataset.course === current.id) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
  syncNav();
}

function renderEmpty() {
  view.innerHTML = `<div class="empty"><h2>No courses selected</h2>
    <p>Choose the courses you are taking this term to start tracking your grades.</p>
    <button type="button" class="primary" id="empty-choose">Select courses</button></div>`;
}

function renderCurrent() {
  if (current) renderCourse();
  else renderEmpty();
}

function syncNav() {
  for (const course of visible()) {
    const button = nav.querySelector(`[data-course="${course.id}"] .nav-meta`);
    if (!button) continue;
    const draft = drafts.get(course.id);
    const { points, weight, pending } = calculate(partsFor(course, draft), draft.grades);
    const waitingCount = course.mode === 'reports' && draft.detail && !reportCount(draft.count);
    button.textContent = waitingCount || !weight ? '—' : pending.length ? fmt(weight, 1) + ' %' : fmt(points, 3) + ' / 10';
    button.title = pending.length ? 'Graded weight' : 'Weighted grade';
    button.classList.toggle('unsaved', dirty(course.id));
  }
}

function renderCourse() {
  const draft = drafts.get(current.id);
  const isReports = current.mode === 'reports';
  const isAS = current.mode === 'assignment';
  const isMalware = current.id === 'MALW';
  const isBlockchain = current.id === 'BLOCKCHAIN';
  const needsCount = isReports && draft.detail && !reportCount(draft.count);
  const parts = partsFor(current, draft);

  view.innerHTML = `
    <div class="heading"><h2>${current.name}</h2></div>
    <div class="metrics" id="metrics"></div>
    <div class="columns">
      <section class="panel" aria-labelledby="marks">
        <div class="panel-heading"><h3 id="marks">Your grades</h3><p>Enter grades out of 10. Leave pending items blank.</p></div>
        ${isReports || isAS || isMalware || isBlockchain ? `<label class="switch"><input type="checkbox" id="detail">
          ${isReports ? 'Enter each report separately' :
            isMalware ? 'Break down the lab grades' :
            isBlockchain ? 'Break down the midterm into two exams' : 'Break down the assignment and presentation'}</label>` : ''}
        ${isReports && draft.detail ? `<form class="count-form" id="count-form">
          <label for="count">Total number of reports</label><div><input id="count" inputmode="numeric" maxlength="2" placeholder="1–50" required>
          <button class="secondary" type="submit">Apply</button></div><small>All reports have equal weight.</small>
          <p class="field-error" id="count-error" role="status"></p></form>` : ''}
        <div class="marks-list">${parts.filter(([id]) => !needsCount || id !== 'reports')
          .map(([id, label, weight]) => markField('mark-' + id, label, fmt(weight, 3) + ' %')).join('')}</div>
        ${isReports ? `<div class="attendance">
          ${markField('attendance', 'Actual attendance', 'Percentage · 80% minimum required')}
          <p id="attendance-status"></p></div>` : ''}
        <div class="save-row"><button type="button" class="primary" id="save">Save grades</button><span id="save-status" role="status"></span></div>
      </section>
      <section class="panel goals" aria-labelledby="goal-title">
        <div class="panel-heading"><h3 id="goal-title">What grade do you need?</h3></div>
        <div id="simulation" class="simulation"></div>
        ${markField('target', 'Custom target', 'Optional · out of 10')}
        <div id="targets"></div>
        <p class="help" id="goal-help"></p>
      </section>
    </div>`;

  view.querySelector('#target').value = draft.target;
  if (isReports) view.querySelector('#attendance').value = draft.attendance;
  if (isReports && draft.detail) view.querySelector('#count').value = draft.count;
  if (isReports || isAS || isMalware || isBlockchain) view.querySelector('#detail').checked = draft.detail;
  for (const [id] of parts) {
    const input = view.querySelector('#mark-' + id);
    if (input) input.value = draft.grades[id] ?? '';
  }
  update();
}

function update() {
  const draft = drafts.get(current.id);
  const parts = partsFor(current, draft);
  const { points, weight, pending, maximum } = calculate(parts, draft.grades);
  const missingCount = current.mode === 'reports' && draft.detail && !reportCount(draft.count);
  const attendance = parseMark(draft.attendance, 100);
  const custom = parseMark(draft.target);
  const countEdited = view.querySelector('#count') && view.querySelector('#count').value !== draft.count;
  let invalid = missingCount || countEdited;
  for (const input of view.querySelectorAll('.field input')) {
    const error = Number.isNaN(parseMark(input.value, input.id === 'attendance' ? 100 : 10));
    input.setAttribute('aria-invalid', String(error));
    invalid ||= error;
  }
  const metrics = view.querySelector('#metrics');
  const range = pending.length ? fmt(points, 5) + '–' + fmt(maximum, 5) : fmt(points, 5);
  const stats = [
    [pending.length ? 'Points earned' : 'Weighted grade', missingCount ? '—' : fmt(points, 5), '/ 10'],
    ['Graded weight', missingCount ? '—' : fmt(weight, 2), '%'],
    [pending.length ? 'Possible final range' : 'Assessment', missingCount ? '—' :
      pending.length ? range : 'Complete', pending.length ? '/ 10' : ''],
  ];
  if (pending.length && weight) stats[1].push('Average for graded work: ' + fmt(points * 100 / weight) + ' / 10');
  metrics.innerHTML = stats.map(([label, value, unit, note]) => `<div class="metric">
    <span>${label}</span><strong>${value} <small>${unit}</small></strong>${note ? `<span>${note}</span>` : ''}</div>`).join('');
  metrics.style.setProperty('--progress', Math.min(100, missingCount ? 0 : weight) + '%');

  if (current.mode === 'reports') {
    const status = view.querySelector('#attendance-status');
    status.textContent = Number.isNaN(attendance) ? 'Enter a percentage between 0 and 100.' :
      attendance === null ? 'Attendance minimum not yet verified.' :
      attendance < 80 ? 'Below the required minimum.' : 'You meet the attendance minimum.';
    status.className = attendance < 80 && attendance !== null ? 'warning' : '';
  }
  const save = view.querySelector('#save');
  save.disabled = invalid || saving || !dirty(current.id);
  view.querySelector('#save-status').textContent = saving ? 'Saving…' :
    countEdited ? 'Apply the report count.' : missingCount ? 'Enter the number of reports.' : invalid ? 'Check the marked fields. Use up to two decimal places.' :
      dirty(current.id) ? 'Unsaved changes' : 'No pending changes';

  const scenario = scenarios.get(current.id);
  const selected = pending.find(([id]) => id === scenario.part);
  const canChoose = !missingCount && pending.length > 1;
  const sim = view.querySelector('#simulation');
  const signature = canChoose ? pending.map(([id]) => id).join() : '';
  if (sim.dataset.signature !== signature) {
    sim.dataset.signature = signature;
    sim.innerHTML = canChoose ? `<label for="part">Calculate for</label><select id="part">
      <option value="">All pending items</option>${pending.map(([id, label]) =>
        `<option value="${id}">${label}</option>`).join('')}</select>
      ${markField('assumption', 'Grade for other pending items', 'Simulation value')}` : '';
    if (canChoose) sim.querySelector('#assumption').value = scenario.assumption;
  }
  if (canChoose) {
    sim.querySelector('#part').value = selected?.[0] ?? '';
    sim.querySelector('#assumption').parentElement.hidden = !selected;
  }

  const assumption = parseMark(scenario.assumption);
  if (canChoose) sim.querySelector('#assumption').setAttribute('aria-invalid', String(Number.isNaN(assumption)));
  const scoped = canChoose && selected;
  const known = scoped ? points + (assumption ?? 0) * (pending.reduce((sum, part) => sum + part[2], 0) - selected[2]) / 100 : points;
  const scope = scoped ? selected[2] : pending.reduce((sum, part) => sum + part[2], 0);
  const targets = [['Pass', 5], ['Good', 7], ['Excellent', 9]];
  if (custom !== null && !Number.isNaN(custom)) targets.push(['Custom', custom]);
  const help = view.querySelector('#goal-help');
  help.textContent = missingCount ? 'Apply the total number of reports to calculate targets.' :
    scoped && (assumption === null || Number.isNaN(assumption)) ? 'Enter a valid grade for the other pending items.' :
    scoped ? 'Minimum grade for ' + selected[1] + ' with the stated assumption.' :
    pending.length === 1 ? 'Minimum grade for ' + pending[0][1] + '.' :
    pending.length ? 'Minimum weighted average across pending items.' : 'Assessment complete.';
  const attendanceUnconfirmed = current.mode === 'reports' && !(attendance >= 80);
  if (attendanceUnconfirmed) {
    help.textContent += ' Grade targets are subject to the 80% attendance minimum.';
  }

  view.querySelector('#targets').innerHTML = targets.map(([label, target]) => {
    let result = { kind: 'waiting' };
    if (!missingCount && (!scoped || (assumption !== null && !Number.isNaN(assumption)))) {
      result = needed(target, known, scope);
    }
    const display = { reached: attendanceUnconfirmed ? 'Grade reached' : 'Reached', impossible: 'Not achievable', waiting: '—' };
    const message = result.kind === 'grade' ? fmt(result.value) + ' / 10' : display[result.kind];
    return `<div class="target"><div><strong>${label}</strong><small>${fmt(target)} / 10</small></div>
      <span class="${result.kind}">${message}</span></div>`;
  }).join('');
  syncNav();
}

nav.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || saving) return;
  current = courses.find(course => course.id === button.dataset.course);
  for (const item of nav.querySelectorAll('button')) item.removeAttribute('aria-current');
  button.setAttribute('aria-current', 'true');
  renderCourse();
});

document.querySelector('#choose-courses').addEventListener('click', () => {
  pickerList.innerHTML = courses.map(course => `<label class="picker-item">
    <input type="checkbox" value="${course.id}" ${enrolled.has(course.id) ? 'checked' : ''}>
    <span><strong>${course.id}</strong> ${course.name}</span></label>`).join('');
  pickerError.textContent = '';
  picker.showModal();
});

picker.addEventListener('click', event => {
  if (event.target !== picker) return;
  const rect = picker.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) picker.close();
});

document.querySelector('#picker-cancel').addEventListener('click', () => picker.close());

document.querySelector('#picker-all').addEventListener('click', () => {
  for (const box of pickerList.querySelectorAll('input')) box.checked = true;
});

document.querySelector('#picker-none').addEventListener('click', () => {
  for (const box of pickerList.querySelectorAll('input')) box.checked = false;
});

document.querySelector('#picker-save').addEventListener('click', async () => {
  const button = document.querySelector('#picker-save');
  const selection = [...pickerList.querySelectorAll('input:checked')].map(box => box.value);
  if (!selection.length) {
    pickerError.textContent = 'Select at least one course.';
    return;
  }
  const hiddenDirty = visible().filter(course => !selection.includes(course.id) && dirty(course.id));
  if (hiddenDirty.length) {
    pickerError.textContent = 'Save your grades for ' + hiddenDirty.map(course => course.id).join(', ') +
      ' before hiding ' + (hiddenDirty.length > 1 ? 'those courses' : 'that course') + '.';
    return;
  }
  button.disabled = true;
  pickerError.textContent = '';
  try {
    const response = await fetch('/api/enrolled', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courses: selection }),
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    enrolled = new Set(selection);
    picker.close();
    renderNav();
    renderCurrent();
  } catch {
    pickerError.textContent = 'Could not save your selection. You can try again.';
  } finally {
    button.disabled = false;
  }
});

view.addEventListener('input', event => {
  const { id, value } = event.target;
  const draft = drafts.get(current.id);
  if (id.startsWith('mark-')) draft.grades[id.slice(5)] = value;
  else if (id === 'target' || id === 'attendance') draft[id] = value;
  else if (id === 'assumption') scenarios.get(current.id).assumption = value;
  else if (id === 'count') view.querySelector('#count-error').textContent = '';
  else return;
  update();
});

view.addEventListener('change', event => {
  if (event.target.id === 'detail') {
    drafts.get(current.id).detail = event.target.checked;
    renderCourse();
    view.querySelector('#detail').focus();
  }
  if (event.target.id === 'part') {
    scenarios.get(current.id).part = event.target.value;
    update();
  }
});

view.addEventListener('submit', event => {
  event.preventDefault();
  const count = view.querySelector('#count').value;
  if (!reportCount(count)) {
    view.querySelector('#count-error').textContent = 'Enter a whole number between 1 and 50.';
    return;
  }
  drafts.get(current.id).count = String(Number(count));
  renderCourse();
  view.querySelector('#count').focus();
});

view.addEventListener('click', async event => {
  if (event.target.id === 'empty-choose') {
    document.querySelector('#choose-courses').click();
    return;
  }
  if (event.target.id !== 'save' || saving) return;
  const id = current.id;
  const payload = JSON.stringify(drafts.get(id));
  saving = true;
  update();
  let failure = false;
  try {
    const response = await fetch('/api/grades/' + id, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: payload,
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    saved.set(id, payload);
  } catch {
    failure = true;
  } finally {
    saving = false;
    if (current?.id === id) {
      update();
      if (failure || !dirty(id)) {
        view.querySelector('#save-status').textContent = failure ? 'Could not save. You can try again.' : 'Grades saved';
      }
    }
  }
});

try {
  const [gradesResponse, enrolledResponse] = await Promise.all([
    fetch('/api/grades'),
    fetch('/api/enrolled'),
  ]);
  if (!gradesResponse.ok || !enrolledResponse.ok) throw new Error('HTTP');
  const stored = await gradesResponse.json();
  const selection = await enrolledResponse.json();
  enrolled = new Set(selection.courses.filter(id => courses.some(course => course.id === id)));
  for (const course of courses) {
    const draft = stored[course.id] ?? blank();
    drafts.set(course.id, draft);
    saved.set(course.id, JSON.stringify(draft));
    scenarios.set(course.id, { part: '', assumption: '7' });
  }
  current = visible()[0] ?? null;
  renderNav();
  renderCurrent();
  loading.hidden = true;
  layout.hidden = false;
} catch {
  loading.textContent = 'Could not load your data. Check that the server is running, then reload.';
}