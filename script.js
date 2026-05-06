/* =====================================================================
   DiaCare - Frontend logic (vanilla JS)
   Multi-step flow: Hero -> Mode -> Gender -> Form -> Result
   Features: live field color feedback, inline glucose estimator,
             inline BMI calculator, model comparison, risk bars.
   ===================================================================== */

// ---------- State ----------
let currentMode      = null;    // 'adult' or 'child'
let selectedGender   = null;    // 'male' or 'female'
let familyHistory    = null;    // 'yes' or 'no'
let glucoseEstimated = false;   // true if glucose came from estimator
let bmiUnit          = 'metric';
let waistUnit        = 'cm';

// Estimator state
const est = {
  activity: null, diet: null, bpHist: null, smoking: null,
  thirst: null, urination: null,
};

// Family history -> pedigree number mapping (never shown to user)
const PEDIGREE_MAP = { no: 0.25, yes: 0.55 };

// ---------- Helpers ----------
const $  = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function show(el) { if (typeof el === 'string') el = $(el); el.hidden = false; }
function hide(el) { if (typeof el === 'string') el = $(el); el.hidden = true;  }
function smoothScroll(target) {
  requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

// ---------- Hero -> flow ----------
$('#startBtn').addEventListener('click', () => {
  hide('#hero');
  show('#flow');
  smoothScroll($('#step-mode'));
});

// ---------- Step 2: Mode ----------
$$('#step-mode .choice').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('#step-mode .choice').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    currentMode = btn.dataset.mode;
    show('#step-gender');
    smoothScroll($('#step-gender'));
  });
});

// ---------- Step 3: Gender ----------
$$('#step-gender .choice').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('#step-gender .choice').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    selectedGender = btn.dataset.gender;

    // Show pregnancies only for females
    if (selectedGender === 'female') show('#pregField');
    else hide('#pregField');

    show('#step-form');
    smoothScroll($('#step-form'));
  });
});

// ---------- Step 4: Family history pills ----------
$$('#familyHistoryGroup .pill').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('#familyHistoryGroup .pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    familyHistory = btn.dataset.fh;
  });
});

// ---------- Live field color feedback ----------
function applyFeedback(fieldEl, val, thresholds) {
  // thresholds: [green_max, amber_max] (everything above amber_max is red)
  fieldEl.classList.remove('fb-green', 'fb-amber', 'fb-red');
  if (val === '' || isNaN(val)) return;
  const v = Number(val);
  if (v <= thresholds[0]) fieldEl.classList.add('fb-green');
  else if (v <= thresholds[1]) fieldEl.classList.add('fb-amber');
  else fieldEl.classList.add('fb-red');
}
function applyBmiFeedback(fieldEl, val) {
  fieldEl.classList.remove('fb-green', 'fb-amber', 'fb-red');
  if (val === '' || isNaN(val)) return;
  const v = Number(val);
  if (v >= 18.5 && v <= 24.9) fieldEl.classList.add('fb-green');
  else if (v >= 25 && v <= 29.9) fieldEl.classList.add('fb-amber');
  else fieldEl.classList.add('fb-red');
}

$('#Glucose').addEventListener('input', (e) =>
  applyFeedback($('[data-field="glucose"]'), e.target.value, [99, 125]));
$('#BloodPressure').addEventListener('input', (e) =>
  applyFeedback($('[data-field="bp"]'), e.target.value, [79, 89]));
$('#BMI').addEventListener('input', (e) =>
  applyBmiFeedback($('[data-field="bmi"]'), e.target.value));
$('#Age').addEventListener('input', (e) =>
  applyFeedback($('[data-field="age"]'), e.target.value, [40, 55]));
$('#Pregnancies').addEventListener('input', (e) =>
  applyFeedback($('[data-field="pregnancies"]'), e.target.value, [4, 8]));

// Glucose estimate badge clears when user types manually
$('#Glucose').addEventListener('input', () => {
  if (glucoseEstimated) {
    glucoseEstimated = false;
    hide('#glucoseEstBadge');
  }
});

// ---------- Collapsible panels ----------
$('#openGlucose').addEventListener('click', (e) => {
  e.preventDefault(); show('#glucosePanel'); smoothScroll($('#glucosePanel'));
});
$('#openBmi').addEventListener('click', (e) => {
  e.preventDefault(); show('#bmiPanel'); smoothScroll($('#bmiPanel'));
});
$$('[data-close]').forEach(b =>
  b.addEventListener('click', () => hide($(b.dataset.close)))
);

// ---------- Glucose estimator ----------
$$('#waistUnitToggle .unit').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('#waistUnitToggle .unit').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    waistUnit = btn.dataset.wu;
    runEstimator();
  });
});

['activity', 'diet', 'bpHist', 'smoking', 'thirst', 'urination'].forEach(group => {
  $$(`[data-group="${group}"] .pill`).forEach(btn => {
    btn.addEventListener('click', () => {
      $$(`[data-group="${group}"] .pill`).forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      est[group] = btn.dataset.v;
      runEstimator();
    });
  });
});

['waist', 'sleep'].forEach(id =>
  $('#' + id).addEventListener('input', runEstimator)
);

// We do not claim to calculate exact glucose.
// We estimate a glucose risk score from lifestyle
// and symptom indicators. This score is mapped to
// an approximate glucose range which is then used
// as input to the prediction model for early
// diabetes risk screening.
function calculateGlucoseRiskScore(inputs) {
  const { waistCm, gender, activity, diet, sleep, bp, smoking, thirst, urination } = inputs;
  let score = 0;

  const waistHigh = gender === 'male' ? 94 : 80;
  if (waistCm > waistHigh + 15) score += 2;
  else if (waistCm > waistHigh) score += 1;

  if (activity === 'rarely')     score += 2;
  else if (activity === 'sometimes') score += 1;

  if (diet === 'unhealthy')  score += 2;
  else if (diet === 'mixed') score += 1;

  if (sleep < 6)      score += 1;
  else if (sleep > 9) score += 1;

  if (bp === 'yes')        score += 1;
  if (smoking === 'yes')   score += 1;
  if (thirst === 'yes')    score += 2;   // key diabetes symptom
  if (urination === 'yes') score += 2;   // key diabetes symptom

  return score;  // max 14
}

// Map risk score -> approximate glucose value used by the model
function scoreToGlucose(score) {
  if (score <= 3) return 90;    // normal range
  if (score <= 6) return 115;   // pre-diabetic range
  return 145;                   // diabetic range
}

let lastRiskScore = null;   // cached so "Use this risk score" knows what to apply

function runEstimator() {
  const waistRaw = parseFloat($('#waist').value);
  const sleep    = parseFloat($('#sleep').value);
  // Need all inputs before showing a score
  if (!waistRaw || !sleep || !est.activity || !est.diet ||
      !est.bpHist || !est.smoking || !est.thirst || !est.urination ||
      !selectedGender) return;

  const waistCm = waistUnit === 'in' ? waistRaw * 2.54 : waistRaw;
  const score = calculateGlucoseRiskScore({
    waistCm, gender: selectedGender,
    activity: est.activity, diet: est.diet, sleep,
    bp: est.bpHist, smoking: est.smoking,
    thirst: est.thirst, urination: est.urination,
  });
  lastRiskScore = score;

  const badge = $('#scoreBadge');
  const msg   = $('#scoreMsg');
  badge.classList.remove('low', 'moderate', 'high');

  if (score <= 3) {
    badge.textContent = 'Low glucose risk';
    badge.classList.add('low');
    msg.textContent = 'Your lifestyle indicators look healthy.';
  } else if (score <= 6) {
    badge.textContent = 'Elevated glucose risk';
    badge.classList.add('moderate');
    msg.textContent = 'Some indicators suggest possible elevated glucose. A blood test is recommended.';
  } else {
    badge.textContent = 'High glucose risk';
    badge.classList.add('high');
    msg.textContent = 'Multiple symptoms indicate high glucose risk. Please get a fasting blood test done soon.';
  }

  // Special red warning when both classic symptoms are present
  if (est.thirst === 'yes' && est.urination === 'yes') show('#classicSymptomsNotice');
  else hide('#classicSymptomsNotice');

  show('#estResult');
}

$('#useEstimate').addEventListener('click', () => {
  if (lastRiskScore === null) return;
  const glucoseValue = scoreToGlucose(lastRiskScore);
  $('#Glucose').value = glucoseValue;
  glucoseEstimated = true;
  show('#glucoseEstBadge');
  applyFeedback($('[data-field="glucose"]'), glucoseValue, [99, 125]);
  hide('#glucosePanel');
});

// ---------- BMI calculator ----------
$$('#bmiUnitToggle .unit').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('#bmiUnitToggle .unit').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    bmiUnit = btn.dataset.bu;
    if (bmiUnit === 'metric') { show('#bmiMetric'); hide('#bmiImperial'); }
    else { hide('#bmiMetric'); show('#bmiImperial'); }
    runBmiCalc();
  });
});
['bmiKg', 'bmiCm', 'bmiLbs', 'bmiFt', 'bmiIn'].forEach(id =>
  $('#' + id).addEventListener('input', runBmiCalc)
);

function runBmiCalc() {
  let bmi = null;
  if (bmiUnit === 'metric') {
    const kg = parseFloat($('#bmiKg').value);
    const cm = parseFloat($('#bmiCm').value);
    if (kg > 0 && cm > 0) bmi = kg / Math.pow(cm / 100, 2);
  } else {
    const lbs = parseFloat($('#bmiLbs').value);
    const ft  = parseFloat($('#bmiFt').value) || 0;
    const ins = parseFloat($('#bmiIn').value) || 0;
    const total = ft * 12 + ins;
    if (lbs > 0 && total > 0) bmi = (lbs / (total * total)) * 703;
  }
  if (bmi === null) return;
  bmi = Math.round(bmi * 10) / 10;

  $('#bmiValue').textContent = bmi;
  const cat = $('#bmiCategory');
  cat.classList.remove('green', 'amber', 'red');
  if (bmi < 18.5)       { cat.textContent = 'Underweight'; cat.classList.add('amber'); }
  else if (bmi < 25)    { cat.textContent = 'Normal';      cat.classList.add('green'); }
  else if (bmi < 30)    { cat.textContent = 'Overweight';  cat.classList.add('amber'); }
  else                  { cat.textContent = 'Obese';       cat.classList.add('red');   }
  show('#bmiResult');
}

$('#useBmi').addEventListener('click', () => {
  const v = $('#bmiValue').textContent;
  if (v === '—') return;
  $('#BMI').value = v;
  applyBmiFeedback($('[data-field="bmi"]'), v);
  hide('#bmiPanel');
});

// ---------- Submit ----------
$('#predictForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  // Validation
  if (!currentMode)    return alert('Please select Adult or Child.');
  if (!selectedGender) return alert('Please select your biological sex.');
  if (!familyHistory)  return alert('Please answer the family history question.');

  const glucose = parseFloat($('#Glucose').value);
  const bp      = parseFloat($('#BloodPressure').value);
  const bmi     = parseFloat($('#BMI').value);
  const age     = parseFloat($('#Age').value);

  if (!(glucose > 0)) return alert('Enter a valid Glucose value.');
  if (!(bp > 0))      return alert('Enter a valid Blood Pressure value.');
  if (!(bmi > 0))     return alert('Enter a valid BMI value.');
  if (!(age > 0 && age <= 120)) return alert('Enter a valid Age (1–120).');

  let pregnancies = 0;
  if (selectedGender === 'female') {
    pregnancies = parseInt($('#Pregnancies').value, 10);
    if (isNaN(pregnancies) || pregnancies < 0) return alert('Enter pregnancies (0 if none).');
  }

  if (currentMode === 'child' && age >= 18)
    return alert('Child mode is for age below 18.');

  // Payload
  const payload = {
    Pregnancies: pregnancies,
    Glucose: glucose,
    BloodPressure: bp,
    BMI: bmi,
    Age: age,
    DiabetesPedigreeFunction: PEDIGREE_MAP[familyHistory],
    glucose_estimated: glucoseEstimated,
  };
  const insulin = parseFloat($('#Insulin').value);
  const skin    = parseFloat($('#SkinThickness').value);
  if (insulin > 0) payload.Insulin = insulin;
  if (skin > 0)    payload.SkinThickness = skin;

  // Submit UI
  const btn = $('#submitBtn');
  btn.disabled = true;
  btn.querySelector('.btn-label').textContent = 'Analyzing…';
  btn.querySelector('.spinner').hidden = false;

  try {
    const url = currentMode === 'child' ? '/predict/child' : '/predict/adult';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!data.ok) { alert(data.error || 'Prediction failed.'); return; }
    renderResult(data, payload);
  } catch (err) {
    console.error(err);
    alert('Network error. Is the server running?');
  } finally {
    btn.disabled = false;
    btn.querySelector('.btn-label').textContent = 'Check my risk';
    btn.querySelector('.spinner').hidden = true;
  }
});

// ---------- Render result (minimal) ----------
function renderResult(data /* , payload */) {
  hide('#step-form');
  show('#step-result');

  const badge = $('#riskBadge');
  const msg   = $('#resultMsg');

  badge.classList.remove('low', 'moderate', 'high');
  badge.classList.add(data.risk_bucket);
  badge.textContent = data.risk;     // "Low Risk" / "Moderate Risk" / "High Risk"

  if (data.risk_bucket === 'low') {
    msg.textContent = 'Your health values look good. Keep it up.';
  } else if (data.risk_bucket === 'moderate') {
    msg.textContent = 'Some values need attention. Consider a checkup.';
  } else {
    msg.textContent = 'Please consult a doctor soon.';
  }

  smoothScroll($('#step-result'));
}

// ---------- Reset ----------
$('#againBtn').addEventListener('click', () => {
  currentMode = null;
  selectedGender = null;
  familyHistory = null;
  glucoseEstimated = false;
  bmiUnit = 'metric'; waistUnit = 'cm';
  Object.keys(est).forEach(k => est[k] = null);
  lastRiskScore = null;
  hide('#classicSymptomsNotice');

  $('#predictForm').reset();
  hide('#glucoseEstBadge');
  hide('#estResult'); hide('#bmiResult');
  hide('#glucosePanel'); hide('#bmiPanel');
  $$('.choice').forEach(b => b.classList.remove('selected'));
  $$('.pill').forEach(b => b.classList.remove('active'));
  $$('.field').forEach(f => f.classList.remove('fb-green', 'fb-amber', 'fb-red'));
  $$('#waistUnitToggle .unit').forEach((b, i) => b.classList.toggle('active', i === 0));
  $$('#bmiUnitToggle .unit').forEach((b, i) => b.classList.toggle('active', i === 0));
  show('#bmiMetric'); hide('#bmiImperial');

  hide('#step-gender'); hide('#step-form'); hide('#step-result');
  hide('#flow');
  show('#hero');
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
