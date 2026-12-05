// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Calculator,
  TrendingUp,
  Target,
  Sliders,
  LayoutDashboard,
  Layers,
  Settings,
  Plus,
  Trash2,
  Save,
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  BookOpen,
  Award,
  GraduationCap,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  FileSpreadsheet,
  Upload,
  HelpCircle,
  Play,
  Edit3,
  Check,
  X,
  Info,
  Smartphone,
  ExternalLink,
  Compass,
  Menu
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Area,
  ComposedChart,
  BarChart,
  Bar
} from 'recharts';

// ============================================================================
// 1. CONSTANTS & STORAGE CONFIGURATION
// ============================================================================
const STORAGE_KEY = 'knust_cwa_records_v1';

const DEFAULT_CLASSIFICATIONS = [
  { label: 'First Class', min: 70.0 },
  { label: 'Second Class (Upper Division)', min: 60.0 },
  { label: 'Second Class (Lower Division)', min: 50.0 },
  { label: 'Pass', min: 45.0 }
];

const getClassificationBadgeClasses = (label) => {
  const normalizedLabel = label.toLowerCase();
  if (normalizedLabel.includes('first class')) {
    return 'bg-emerald-100 text-emerald-900 border-emerald-300';
  }
  if (normalizedLabel.includes('second class') && normalizedLabel.includes('upper')) {
    return 'bg-blue-100 text-blue-900 border-blue-300';
  }
  if (normalizedLabel.includes('second class') && normalizedLabel.includes('lower')) {
    return 'bg-amber-100 text-amber-900 border-amber-300';
  }
  if (normalizedLabel.includes('third')) {
    return 'bg-orange-100 text-orange-900 border-orange-300';
  }
  return 'bg-slate-100 text-slate-800 border-slate-300';
};

// ============================================================================
// 2. CORE MATHEMATICAL ENGINE (PURE, FULL-PRECISION FUNCTIONS)
// ============================================================================

/**
 * Validates a single course entry.
 * - Credit hours must be a finite positive number (> 0).
 * - Mark must be a finite number between 0 and 100 inclusive (0 is valid).
 */
export function validateCourse(course) {
  const errors = {};
  const rawCredit = course.credit;
  const rawMark = course.mark;

  const isCreditEmpty = rawCredit === '' || rawCredit === null || rawCredit === undefined;
  const isMarkEmpty = rawMark === '' || rawMark === null || rawMark === undefined;

  if (isCreditEmpty && isMarkEmpty && !course.code?.trim() && !course.name?.trim()) {
    return { isValid: false, isEmptyRow: true, errors: {} };
  }

  const creditNum = Number(rawCredit);
  if (isCreditEmpty || Number.isNaN(creditNum) || !Number.isFinite(creditNum)) {
    errors.credit = 'Enter credit hours';
  } else if (creditNum <= 0) {
    errors.credit = 'Credits must be > 0';
  }

  const markNum = Number(rawMark);
  if (isMarkEmpty || Number.isNaN(markNum) || !Number.isFinite(markNum)) {
    errors.mark = 'Enter mark (0–100)';
  } else if (markNum < 0 || markNum > 100) {
    errors.mark = 'Mark must be 0–100';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    isEmptyRow: false,
    errors,
    creditNum: Object.keys(errors).length === 0 ? creditNum : 0,
    markNum: Object.keys(errors).length === 0 ? markNum : 0
  };
}

/**
 * Calculates Semester CWA using the strict credit-weighted formula:
 * Semester CWA = Σ(Credit Hours × Course Marks) / Σ(Credit Hours)
 * Maintains full floating-point precision internally.
 */
export function calculateSemesterMetrics(courses = []) {
  let totalCredits = 0;
  let totalWeightedMarks = 0;
  let validCourseCount = 0;
  let invalidCourseCount = 0;

  for (const course of courses) {
    const validation = validateCourse(course);
    if (validation.isEmptyRow) {
      continue;
    }
    if (!validation.isValid) {
      invalidCourseCount += 1;
      continue;
    }
    validCourseCount += 1;
    totalCredits += validation.creditNum;
    totalWeightedMarks += validation.creditNum * validation.markNum;
  }

  const cwa = totalCredits > 0 ? totalWeightedMarks / totalCredits : null;

  return {
    cwa, // Full precision float or null if totalCredits === 0
    totalCredits,
    totalWeightedMarks,
    validCourseCount,
    invalidCourseCount
  };
}

/**
 * Calculates Cumulative CWA across multiple semesters using the strict credit-weighted formula:
 * Cumulative CWA = Σ(All Credit Hours × All Course Marks) / Σ(All Credit Hours)
 * NEVER averages semester CWAs directly.
 */
export function calculateCumulativeMetrics(semesters = []) {
  let cumulativeCredits = 0;
  let cumulativeWeightedMarks = 0;
  let totalValidCourses = 0;
  let unweightedSemesterCwaSum = 0;
  let countedSemestersForUnweighted = 0;

  const semesterBreakdown = semesters.map((sem) => {
    const semMetrics = calculateSemesterMetrics(sem.courses || []);
    cumulativeCredits += semMetrics.totalCredits;
    cumulativeWeightedMarks += semMetrics.totalWeightedMarks;
    totalValidCourses += semMetrics.validCourseCount;

    if (semMetrics.cwa !== null) {
      unweightedSemesterCwaSum += semMetrics.cwa;
      countedSemestersForUnweighted += 1;
    }

    const runningCumulativeCwa =
      cumulativeCredits > 0 ? cumulativeWeightedMarks / cumulativeCredits : null;

    return {
      ...sem,
      metrics: semMetrics,
      runningCumulativeCwa,
      runningTotalCredits: cumulativeCredits
    };
  });

  // Compute deltas between consecutive valid semesters
  const enrichedBreakdown = semesterBreakdown.map((item, idx) => {
    if (idx === 0 || item.metrics.cwa === null) {
      return { ...item, deltaFromPrevious: null };
    }
    const prev = semesterBreakdown[idx - 1];
    const delta =
      prev && prev.metrics.cwa !== null ? item.metrics.cwa - prev.metrics.cwa : null;
    return { ...item, deltaFromPrevious: delta };
  });

  const cumulativeCwa =
    cumulativeCredits > 0 ? cumulativeWeightedMarks / cumulativeCredits : null;

  const unweightedAverageOfSemesters =
    countedSemestersForUnweighted > 0
      ? unweightedSemesterCwaSum / countedSemestersForUnweighted
      : null;

  const validSemesters = enrichedBreakdown.filter((s) => s.metrics.cwa !== null);

  let highestSemester = null;
  let lowestSemester = null;
  for (const s of validSemesters) {
    if (!highestSemester || s.metrics.cwa > highestSemester.metrics.cwa) {
      highestSemester = s;
    }
    if (!lowestSemester || s.metrics.cwa < lowestSemester.metrics.cwa) {
      lowestSemester = s;
    }
  }

  const mostRecentSemester =
    validSemesters.length > 0 ? validSemesters[validSemesters.length - 1] : null;
  const previousSemester =
    validSemesters.length > 1 ? validSemesters[validSemesters.length - 2] : null;

  const latestTrendDelta =
    mostRecentSemester && previousSemester
      ? mostRecentSemester.metrics.cwa - previousSemester.metrics.cwa
      : null;

  return {
    cumulativeCwa,
    cumulativeCredits,
    cumulativeWeightedMarks,
    totalValidCourses,
    completedSemestersCount: validSemesters.length,
    unweightedAverageOfSemesters,
    highestSemester,
    lowestSemester,
    mostRecentSemester,
    latestTrendDelta,
    semesterBreakdown: enrichedBreakdown
  };
}

/**
 * Target CWA Calculation:
 * Required Semester Average = [(Target CWA × (Completed Credits + Upcoming Credits)) - (Current CWA × Completed Credits)] / Upcoming Credits
 */
export function calculateTargetRequirement({
  currentCwa,
  completedCredits,
  upcomingCredits,
  targetCwa
}) {
  const cur = Number(currentCwa);
  const comp = Number(completedCredits);
  const upc = Number(upcomingCredits);
  const tgt = Number(targetCwa);

  if (
    Number.isNaN(cur) ||
    Number.isNaN(comp) ||
    Number.isNaN(upc) ||
    Number.isNaN(tgt) ||
    cur < 0 ||
    cur > 100 ||
    comp < 0 ||
    upc <= 0 ||
    tgt < 0 ||
    tgt > 100
  ) {
    return { isValid: false, error: 'Please provide valid positive credits and marks between 0 and 100.' };
  }

  const totalFutureCredits = comp + upc;
  const requiredTotalPoints = tgt * totalFutureCredits;
  const currentPoints = cur * comp;
  const requiredUpcomingPoints = requiredTotalPoints - currentPoints;
  const requiredAverage = requiredUpcomingPoints / upc;

  let status = 'achievable';
  if (requiredAverage > 100) {
    status = 'unachievable';
  } else if (requiredAverage <= 0) {
    status = 'already_met';
  } else if (requiredAverage >= 85) {
    status = 'challenging';
  }

  return {
    isValid: true,
    requiredAverage,
    totalFutureCredits,
    requiredUpcomingPoints,
    status
  };
}

/**
 * Next-Semester Projector Calculation:
 * Allows a student who already knows their Current CWA & Completed Credits
 * to add ONE semester of courses and compute their projected new Cumulative CWA.
 * Formula:
 * Prior Weighted Marks = Current CWA × Completed Credits
 * Projected Cumulative CWA = (Prior Weighted Marks + New Semester Weighted Marks) / (Completed Credits + New Semester Credits)
 */
export function calculateNextSemesterProjection({
  currentCwa,
  completedCredits,
  newCourses = []
}) {
  const cur = Number(currentCwa);
  const comp = Number(completedCredits);

  const isCurrentValid =
    currentCwa !== '' &&
    currentCwa !== null &&
    !Number.isNaN(cur) &&
    Number.isFinite(cur) &&
    cur >= 0 &&
    cur <= 100;

  const isCompletedValid =
    completedCredits !== '' &&
    completedCredits !== null &&
    !Number.isNaN(comp) &&
    Number.isFinite(comp) &&
    comp >= 0;

  const semMetrics = calculateSemesterMetrics(newCourses);

  if (!isCurrentValid || !isCompletedValid) {
    return {
      isValid: false,
      error: 'Enter a valid Current CWA (0–100) and Completed Credits (0 or more).',
      semMetrics
    };
  }

  const totalCombinedCredits = comp + semMetrics.totalCredits;
  if (totalCombinedCredits <= 0) {
    return {
      isValid: false,
      error: 'Total combined credits must be greater than zero.',
      semMetrics
    };
  }

  const priorWeightedMarks = cur * comp;
  const combinedWeightedMarks = priorWeightedMarks + semMetrics.totalWeightedMarks;
  const projectedCumulativeCwa = combinedWeightedMarks / totalCombinedCredits;
  const delta = projectedCumulativeCwa - cur;

  return {
    isValid: true,
    priorCwa: cur,
    priorCredits: comp,
    priorWeightedMarks,
    semMetrics,
    combinedWeightedMarks,
    totalCombinedCredits,
    projectedCumulativeCwa,
    delta
  };
}

/**
 * Formats a CWA float strictly to 2 decimal places without intermediate rounding distortion.
 */
export function formatCWA(value, fallback = '0.00') {
  if (value === null || value === undefined || Number.isNaN(value) || !Number.isFinite(value)) {
    return fallback;
  }
  return value.toFixed(2);
}

// ============================================================================
// 3. SAMPLE ACADEMIC TRANSCRIPT (OPTIONAL ONE-CLICK DEMO LOADER)
// ============================================================================
function createSampleTranscript() {
  return [
    {
      id: 'sem-y1s1',
      name: 'Year 1 - Semester 1',
      createdAt: new Date('2024-01-15').toISOString(),
      courses: [
        { id: 'c1', code: 'MATH 151', name: 'Algebra and Trigonometry', credit: 3, mark: 76 },
        { id: 'c2', code: 'CSM 151', name: 'Information Technology I', credit: 3, mark: 82 },
        { id: 'c3', code: 'PHYS 151', name: 'Mechanics & Thermal Physics', credit: 3, mark: 68 },
        { id: 'c4', code: 'ENGL 157', name: 'Communication Skills I', credit: 2, mark: 74 },
        { id: 'c5', code: 'ECON 151', name: 'Elements of Economics I', credit: 2, mark: 71 },
        { id: 'c6', code: 'STAT 151', name: 'Elementary Probability', credit: 3, mark: 79 }
      ]
    },
    {
      id: 'sem-y1s2',
      name: 'Year 1 - Semester 2',
      createdAt: new Date('2024-06-20').toISOString(),
      courses: [
        { id: 'c7', code: 'MATH 152', name: 'Calculus with Analysis', credit: 3, mark: 72 },
        { id: 'c8', code: 'CSM 152', name: 'Information Technology II', credit: 3, mark: 85 },
        { id: 'c9', code: 'CSM 158', name: 'Programming with C++', credit: 3, mark: 81 },
        { id: 'c10', code: 'ENGL 158', name: 'Communication Skills II', credit: 2, mark: 77 },
        { id: 'c11', code: 'STAT 152', name: 'Statistical Methods', credit: 3, mark: 74 },
        { id: 'c12', code: 'ECON 152', name: 'Elements of Economics II', credit: 2, mark: 69 }
      ]
    },
    {
      id: 'sem-y2s1',
      name: 'Year 2 - Semester 1',
      createdAt: new Date('2025-01-18').toISOString(),
      courses: [
        { id: 'c13', code: 'CSM 251', name: 'Data Structures & Algorithms', credit: 3, mark: 84 },
        { id: 'c14', code: 'CSM 253', name: 'Discrete Mathematics', credit: 3, mark: 78 },
        { id: 'c15', code: 'CSM 255', name: 'Digital Computer Design', credit: 3, mark: 75 },
        { id: 'c16', code: 'MATH 251', name: 'Linear Algebra', credit: 3, mark: 73 },
        { id: 'c17', code: 'CSM 257', name: 'Object-Oriented Programming', credit: 3, mark: 86 }
      ]
    }
  ];
}

// ============================================================================
// 4. AUTOMATED MATHEMATICAL VERIFICATION SUITE (12 TEST CASES)
// ============================================================================
function runEngineVerificationTests() {
  const results = [];

  // Test 1: Single course
  const t1 = calculateSemesterMetrics([{ code: 'MATH 151', name: 'Algebra', credit: 3, mark: 75 }]);
  results.push({
    id: 1,
    name: 'Single Course Calculation',
    expected: '75.00',
    actual: formatCWA(t1.cwa),
    pass: Math.abs(t1.cwa - 75.0) < 1e-9
  });

  // Test 2: Multiple courses with equal credits
  const t2 = calculateSemesterMetrics([
    { credit: 3, mark: 70 },
    { credit: 3, mark: 80 }
  ]);
  results.push({
    id: 2,
    name: 'Multiple Courses (Equal Credits)',
    expected: '75.00',
    actual: formatCWA(t2.cwa),
    pass: Math.abs(t2.cwa - 75.0) < 1e-9
  });

  // Test 3: Courses with different credit hours (Prompt example: 3*75 + 3*68 + 2*80 + 2*65 = 719 / 10 = 71.90)
  const t3 = calculateSemesterMetrics([
    { name: 'Mathematics', credit: 3, mark: 75 },
    { name: 'Statistics', credit: 3, mark: 68 },
    { name: 'Computing', credit: 2, mark: 80 },
    { name: 'Economics', credit: 2, mark: 65 }
  ]);
  results.push({
    id: 3,
    name: 'Mixed Credit Hours Weighting (Prompt Spec)',
    expected: '71.90',
    actual: formatCWA(t3.cwa),
    pass: Math.abs(t3.cwa - 71.9) < 1e-9
  });

  // Test 4: Semester with a zero mark (0 is valid, not ignored)
  const t4 = calculateSemesterMetrics([
    { credit: 3, mark: 80 },
    { credit: 1, mark: 0 }
  ]);
  results.push({
    id: 4,
    name: 'Semester Including Valid Zero (0) Mark',
    expected: '60.00',
    actual: formatCWA(t4.cwa),
    pass: Math.abs(t4.cwa - 60.0) < 1e-9 && t4.totalCredits === 4
  });

  // Test 5: Decimal marks precision (no premature rounding)
  const t5 = calculateSemesterMetrics([
    { credit: 3, mark: 72.55 },
    { credit: 2, mark: 68.45 }
  ]);
  // (217.65 + 136.90) / 5 = 354.55 / 5 = 70.91
  results.push({
    id: 5,
    name: 'Decimal Marks Full Floating-Point Precision',
    expected: '70.91',
    actual: formatCWA(t5.cwa),
    pass: Math.abs(t5.cwa - 70.91) < 1e-9
  });

  // Test 6: Invalid credit hours rejected (negative & zero)
  const t6 = calculateSemesterMetrics([
    { credit: -3, mark: 90 },
    { credit: 0, mark: 85 },
    { credit: 3, mark: 70 }
  ]);
  results.push({
    id: 6,
    name: 'Rejection of Negative & Zero Credit Hours',
    expected: '70.00 (3 credits)',
    actual: `${formatCWA(t6.cwa)} (${t6.totalCredits} credits)`,
    pass: Math.abs(t6.cwa - 70.0) < 1e-9 && t6.totalCredits === 3
  });

  // Test 7: Empty course entries excluded safely without NaN
  const t7 = calculateSemesterMetrics([
    { code: '', name: '', credit: '', mark: '' },
    { credit: 2, mark: 82 }
  ]);
  results.push({
    id: 7,
    name: 'Exclusion of Blank Rows & Zero-Division Guard',
    expected: '82.00',
    actual: formatCWA(t7.cwa),
    pass: Math.abs(t7.cwa - 82.0) < 1e-9 && t7.validCourseCount === 1
  });

  // Test 8: Cumulative CWA across multiple semesters (Weighted vs Simple Average check)
  // Sem 1: 10 credits @ 80.00 = 800 pts
  // Sem 2: 20 credits @ 65.00 = 1300 pts
  // True Cumulative = 2100 / 30 = 70.00 (Simple avg would wrongly be 72.50)
  const t8 = calculateCumulativeMetrics([
    { id: 's1', name: 'Sem 1', courses: [{ credit: 10, mark: 80 }] },
    { id: 's2', name: 'Sem 2', courses: [{ credit: 20, mark: 65 }] }
  ]);
  results.push({
    id: 8,
    name: 'Multi-Semester Weighted Cumulative CWA (Not Simple Avg)',
    expected: '70.00',
    actual: formatCWA(t8.cumulativeCwa),
    pass: Math.abs(t8.cumulativeCwa - 70.0) < 1e-9
  });

  // Test 9: Editing a previously saved course recalculates cumulative accurately
  const editedSemesters = [
    { id: 's1', name: 'Sem 1', courses: [{ id: 'c1', credit: 10, mark: 80 }] },
    { id: 's2', name: 'Sem 2', courses: [{ id: 'c2', credit: 20, mark: 80 }] }
  ];
  const t9 = calculateCumulativeMetrics(editedSemesters);
  results.push({
    id: 9,
    name: 'Editing Saved Course Recalculation',
    expected: '80.00',
    actual: formatCWA(t9.cumulativeCwa),
    pass: Math.abs(t9.cumulativeCwa - 80.0) < 1e-9
  });

  // Test 10: Deleting a course updates semester & cumulative CWA
  const afterDelete = calculateCumulativeMetrics([
    {
      id: 's1',
      name: 'Sem 1',
      courses: [{ id: 'c1', credit: 3, mark: 76 }] // removed second course
    }
  ]);
  results.push({
    id: 10,
    name: 'Deleting Course Updates Credits & CWA',
    expected: '76.00 (3 cr)',
    actual: `${formatCWA(afterDelete.cumulativeCwa)} (${afterDelete.cumulativeCredits} cr)`,
    pass: Math.abs(afterDelete.cumulativeCwa - 76.0) < 1e-9 && afterDelete.cumulativeCredits === 3
  });

  // Test 11: Target CWA calculation (Prompt example: cur=65.50, comp=45, upc=18, tgt=70.00)
  // [(70 * 63) - (65.5 * 45)] / 18 = (4410 - 2947.5) / 18 = 1462.5 / 18 = 81.25
  const t11 = calculateTargetRequirement({
    currentCwa: 65.5,
    completedCredits: 45,
    upcomingCredits: 18,
    targetCwa: 70.0
  });
  results.push({
    id: 11,
    name: 'Target CWA Required Semester Average (Prompt Spec)',
    expected: '81.25',
    actual: formatCWA(t11.requiredAverage),
    pass: t11.isValid && Math.abs(t11.requiredAverage - 81.25) < 1e-9
  });

  // Test 12: What-If simulation (+5 marks across courses)
  const baseSim = [{ id: 's1', name: 'Sem 1', courses: [{ credit: 3, mark: 70 }, { credit: 3, mark: 74 }] }];
  const simPlus5 = baseSim.map((s) => ({
    ...s,
    courses: s.courses.map((c) => ({ ...c, mark: Math.min(100, c.mark + 5) }))
  }));
  const t12 = calculateCumulativeMetrics(simPlus5);
  results.push({
    id: 12,
    name: 'What-If Non-Destructive Simulation (+5 Marks)',
    expected: '77.00',
    actual: formatCWA(t12.cumulativeCwa),
    pass: Math.abs(t12.cumulativeCwa - 77.0) < 1e-9
  });

  // Test 13: Next-Semester Projector (Prior: 68.00 CWA across 45 credits + New Sem: 15 credits @ 76.00)
  // Prior pts = 3060, New pts = 1140, Combined = 4200 / 60 = 70.00 (+2.00 delta)
  const t13 = calculateNextSemesterProjection({
    currentCwa: 68.0,
    completedCredits: 45,
    newCourses: [
      { credit: 3, mark: 76 },
      { credit: 3, mark: 76 },
      { credit: 3, mark: 76 },
      { credit: 3, mark: 76 },
      { credit: 3, mark: 76 }
    ]
  });
  results.push({
    id: 13,
    name: 'Next-Semester Projector (Prior CWA + New Semester)',
    expected: '70.00 (+2.00)',
    actual: `${formatCWA(t13.projectedCumulativeCwa)} (+${t13.delta.toFixed(2)})`,
    pass:
      t13.isValid &&
      Math.abs(t13.projectedCumulativeCwa - 70.0) < 1e-9 &&
      Math.abs(t13.delta - 2.0) < 1e-9
  });

  // Test 14: Next-Semester Projector with zero prior credits (Freshman Sem 1)
  const t14 = calculateNextSemesterProjection({
    currentCwa: 0,
    completedCredits: 0,
    newCourses: [
      { credit: 3, mark: 74 },
      { credit: 2, mark: 79 }
    ]
  });
  // (222 + 158) / 5 = 380 / 5 = 76.00
  results.push({
    id: 14,
    name: 'Next-Semester Projector (Zero Prior Credits Guard)',
    expected: '76.00',
    actual: formatCWA(t14.projectedCumulativeCwa),
    pass: t14.isValid && Math.abs(t14.projectedCumulativeCwa - 76.0) < 1e-9
  });

  return results;
}

// ============================================================================
// 5. REUSABLE UI COMPONENTS
// ============================================================================

function ToastBanner({ toast, onDismiss }) {
  if (!toast) return null;
  const styles = {
    success: 'bg-emerald-900 text-white border-emerald-700',
    error: 'bg-rose-900 text-white border-rose-700',
    info: 'bg-slate-900 text-white border-slate-700'
  };
  return (
    <div
      role="status"
      className={`fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:max-w-md z-50 flex items-center justify-between gap-3 px-4 py-3 rounded-xl border shadow-xl transition-all ${
        styles[toast.type] || styles.info
      }`}
    >
      <div className="flex items-center gap-2.5 text-sm font-medium">
        {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />}
        {toast.type === 'error' && <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />}
        {toast.type === 'info' && <Info className="w-5 h-5 text-sky-400 shrink-0" />}
        <span>{toast.message}</span>
      </div>
      <button
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="p-1 rounded-lg hover:bg-white/10 text-white/80 hover:text-white"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function ConfirmModal({ isOpen, title, message, confirmLabel = 'Confirm', danger = true, onConfirm, onCancel }) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-start gap-3.5">
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              danger ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'
            }`}
          >
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">{title}</h3>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm transition-colors ${
              danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#082052] hover:brightness-110'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 6. LANDING PAGE COMPONENT
// ============================================================================
function LandingView({ onEnterApp, hasSavedData, cumulativeCwa }) {
  const features = [
    {
      icon: Calculator,
      title: 'Exact Credit-Weighted Engine',
      desc: 'Computes Σ(Credit Hours × Marks) ÷ Σ(Credit Hours) with full floating-point precision—never distorted by unweighted averages.'
    },
    {
      icon: Compass,
      title: 'Next-Semester CWA Projector',
      desc: 'Already know your current CWA and total credits from your portal? Add one upcoming semester to see your exact projected Cumulative CWA.'
    },
    {
      icon: Layers,
      title: 'Multi-Semester Transcript Vault',
      desc: 'Organize every academic year and semester from Level 100 to Level 400. Edit courses, audit credit loads, and export official CSV/PDF reports.'
    },
    {
      icon: Target,
      title: 'CWA Target & What-If Lab',
      desc: 'Forecast the semester average needed for your goal or test grade changes across courses without altering saved records.'
    }
  ];

  return (
    <div className="min-h-screen bg-[#F8F0E5] text-[#082052] flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-[#082052]/95 backdrop-blur-md border-b border-slate-800 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F8F0E5] flex items-center justify-center text-[#082052] font-extrabold shadow-md">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <span className="font-extrabold tracking-tight text-base sm:text-lg block leading-none">
                CWA Calculator
              </span>
              <span className="text-xs font-medium text-[#F8F0E5] tracking-wider uppercase">
                Calculate. Track. Improve.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {hasSavedData && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-800 text-[#F8F0E5] border border-slate-700 tabular-nums">
                Saved CWA: {formatCWA(cumulativeCwa)}
              </span>
            )}
            <button
              onClick={() => onEnterApp('dashboard')}
              className="px-4 py-2 rounded-xl bg-[#F8F0E5] hover:brightness-95 text-[#082052] font-bold text-sm transition-all shadow-sm"
            >
              Open Workspace
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden bg-gradient-to-b from-[#082052] via-[#082052] to-[#082052] text-white py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
          <div className="max-w-5xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-[#F8F0E5] text-xs font-semibold tracking-wide mb-6">
              <Sparkles className="w-3.5 h-3.5" />
              Built for students tracking their academic progress
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.15]">
              CWA Calculator
              <span className="block mt-2 text-transparent bg-clip-text bg-gradient-to-r from-[#F8F0E5] via-[#F8F0E5] to-white">
                Calculate. Track. Improve.
              </span>
            </h1>

            <p className="mt-6 max-w-2xl mx-auto text-base sm:text-lg text-slate-200 leading-relaxed">
              A precision academic companion for tracking your credit-weighted Cumulative Weighted Average. Calculate semester results, monitor multi-year progression, and plan future targets offline or on any device.
            </p>

            <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4">
              <button
                onClick={() => onEnterApp('calculator')}
                className="w-full sm:w-auto px-7 py-4 rounded-xl bg-[#F8F0E5] hover:brightness-95 text-[#082052] font-extrabold text-base shadow-lg shadow-[#F8F0E5]/20 flex items-center justify-center gap-2.5 transition-all"
              >
                <Calculator className="w-5 h-5" />
                Launch Calculator
              </button>
              <button
                onClick={() => onEnterApp('projector')}
                className="w-full sm:w-auto px-7 py-4 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-[#F8F0E5]/40 font-bold text-base flex items-center justify-center gap-2.5 transition-all"
              >
                <Compass className="w-5 h-5 text-[#F8F0E5]" />
                Project Next Semester
              </button>
              <button
                onClick={() => onEnterApp('tracker')}
                className="w-full sm:w-auto px-7 py-4 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-base flex items-center justify-center gap-2.5 transition-all"
              >
                <TrendingUp className="w-5 h-5 text-sky-300" />
                Track Performance
              </button>
            </div>

            {/* Formula Transparency Pill */}
            <div className="mt-12 inline-block bg-slate-950/50 border border-white/10 rounded-2xl px-5 py-3.5 text-left sm:text-center">
              <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                Official Credit-Weighted Formula
              </p>
              <p className="mt-1 font-mono text-xs sm:text-sm text-sky-200">
                CWA = Σ (Credit Hours × Course Marks) ÷ Σ (Credit Hours)
              </p>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="text-center mb-12">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
              Everything You Need to Master Your Academic Journey
            </h2>
            <p className="mt-2 text-slate-600 text-sm sm:text-base">
              Fast, private, offline-capable local storage with zero account friction.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {features.map((feat, index) => {
              const Icon = feat.icon;
              return (
                <div
                  key={index}
                  className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow"
                >
                  <div className="w-12 h-12 rounded-xl bg-[#F8F0E5] text-[#082052] flex items-center justify-center mb-4">
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">{feat.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-6 px-4 text-center text-xs text-slate-500">
        CWA Calculator • Calculate. Track. Improve. • All academic records remain privately stored on your device.
      </footer>
    </div>
  );
}

// ============================================================================
// 7. MAIN APPLICATION WORKSPACE
// ============================================================================
export default function App() {
  // View mode: 'workspace' (default for instant utility) or 'landing'
  const [viewMode, setViewMode] = useState('workspace');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Persistent State in LocalStorage
  const [semesters, setSemesters] = useState([]);
  const [classificationBounds, setClassificationBounds] = useState(DEFAULT_CLASSIFICATIONS);
  const [showClassificationOnDashboard, setShowClassificationOnDashboard] = useState(true);
  const [isLoaded, setIsLoaded] = useState(false);
  const [reportDate, setReportDate] = useState('');
  const [projectorBaseline, setProjectorBaseline] = useState(null);

  useEffect(() => {
    setReportDate(new Date().toLocaleDateString());
  }, []);

  useEffect(() => {
    if (!isMobileSidebarOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsMobileSidebarOpen(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileSidebarOpen]);

  // Semester Calculator State
  const [editingSemesterId, setEditingSemesterId] = useState(null);
  const [semesterLabel, setSemesterLabel] = useState('Year 1 - Semester 1');
  const [draftCourses, setDraftCourses] = useState([
    { id: 'row-1', code: '', name: '', credit: '3', mark: '' },
    { id: 'row-2', code: '', name: '', credit: '3', mark: '' },
    { id: 'row-3', code: '', name: '', credit: '3', mark: '' },
    { id: 'row-4', code: '', name: '', credit: '2', mark: '' }
  ]);

  // Next-Semester Projector State (Current CWA + Total Credits + 1 New Semester)
  const [projectorPriorCwa, setProjectorPriorCwa] = useState('');
  const [projectorPriorCredits, setProjectorPriorCredits] = useState('');
  const [projectorCourses, setProjectorCourses] = useState([
    { id: 'proj-row-1', code: '', name: '', credit: '3', mark: '' }
  ]);
  const [projectorSemName, setProjectorSemName] = useState('Upcoming Semester');
  const [projectorManuallyEdited, setProjectorManuallyEdited] = useState(false);

  // Cumulative Accordion State
  const [expandedSemesterIds, setExpandedSemesterIds] = useState({});

  // Target Calculator State
  const [targetInputs, setTargetInputs] = useState({
    currentCwa: '',
    completedCredits: '',
    upcomingCredits: '18',
    targetCwa: '70.00'
  });
  const [targetManuallyEdited, setTargetManuallyEdited] = useState(false);

  // What-If Sandbox State
  const [sandboxSemesters, setSandboxSemesters] = useState([]);

  // Verification Suite State
  const [testResults, setTestResults] = useState(null);

  // Toast & Confirmation Modal State
  const [toast, setToast] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    danger: true,
    onConfirm: () => {}
  });

  // PWA Install Prompt Event
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const fileInputRef = useRef(null);

  const showToast = (message, type = 'info') => {
    setToast({ message, type });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Listen for PWA beforeinstallprompt
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Load initial data from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.semesters)) {
          setSemesters(parsed.semesters);
          if (parsed.semesters.length > 0) {
            setSemesterLabel(`Year ${Math.floor(parsed.semesters.length / 2) + 1} - Semester ${(parsed.semesters.length % 2) + 1}`);
          }
        }
        if (Array.isArray(parsed.classificationBounds)) {
          setClassificationBounds(parsed.classificationBounds);
        }
        if (typeof parsed.showClassificationOnDashboard === 'boolean') {
          setShowClassificationOnDashboard(parsed.showClassificationOnDashboard);
        }
      }
    } catch (err) {
      console.error('Failed to read localStorage:', err);
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // Save data to localStorage on change
  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          semesters,
          classificationBounds,
          showClassificationOnDashboard,
          updatedAt: new Date().toISOString()
        })
      );
    } catch (err) {
      console.error('Failed to write localStorage:', err);
    }
  }, [semesters, classificationBounds, showClassificationOnDashboard, isLoaded]);

  // Core Cumulative Metrics Memo
  const cumulativeMetrics = useMemo(() => calculateCumulativeMetrics(semesters), [semesters]);

  // Sync Target Calculator defaults when saved data changes (unless user typed custom numbers)
  useEffect(() => {
    if (!targetManuallyEdited) {
      setTargetInputs((prev) => ({
        ...prev,
        currentCwa:
          cumulativeMetrics.cumulativeCwa !== null
            ? cumulativeMetrics.cumulativeCwa.toFixed(2)
            : '',
        completedCredits:
          cumulativeMetrics.cumulativeCredits > 0
            ? String(cumulativeMetrics.cumulativeCredits)
            : ''
      }));
    }
  }, [cumulativeMetrics.cumulativeCwa, cumulativeMetrics.cumulativeCredits, targetManuallyEdited]);

  // Sync Sandbox clone whenever saved semesters change
  useEffect(() => {
    setSandboxSemesters(JSON.parse(JSON.stringify(semesters)));
  }, [semesters]);

  // Draft Semester Live Metrics
  const draftMetrics = useMemo(() => calculateSemesterMetrics(draftCourses), [draftCourses]);

  // Next-Semester Projector Live Metrics
  const projectionResult = useMemo(
    () =>
      calculateNextSemesterProjection({
        currentCwa: projectorPriorCwa,
        completedCredits: projectorPriorCredits,
        newCourses: projectorCourses
      }),
    [projectorPriorCwa, projectorPriorCredits, projectorCourses]
  );

  // Sandbox Live Metrics
  const sandboxMetrics = useMemo(
    () => calculateCumulativeMetrics(sandboxSemesters),
    [sandboxSemesters]
  );

  // Optional User-Configured Classification Lookup
  const matchedClassification = useMemo(() => {
    if (
      !showClassificationOnDashboard ||
      cumulativeMetrics.cumulativeCwa === null ||
      classificationBounds.length === 0
    ) {
      return null;
    }
    const cwa = cumulativeMetrics.cumulativeCwa;
    const sorted = [...classificationBounds]
      .filter((b) => b.label?.trim() && b.min !== '' && !Number.isNaN(Number(b.min)))
      .sort((a, b) => Number(b.min) - Number(a.min));
    return sorted.find((b) => cwa >= Number(b.min)) || null;
  }, [showClassificationOnDashboard, cumulativeMetrics.cumulativeCwa, classificationBounds]);

  // ============================================================================
  // HANDLERS: SEMESTER CALCULATOR
  // ============================================================================
  const handleAddDraftRow = () => {
    setDraftCourses((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: '',
        name: '',
        credit: '3',
        mark: ''
      }
    ]);
  };

  const handleUpdateDraftRow = (id, field, value) => {
    setDraftCourses((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveDraftRow = (id) => {
    if (draftCourses.length <= 1) {
      setDraftCourses([{ id: `row-${Date.now()}`, code: '', name: '', credit: '3', mark: '' }]);
      return;
    }
    setDraftCourses((prev) => prev.filter((row) => row.id !== id));
  };

  const handleClearDraftForm = () => {
    setEditingSemesterId(null);
    setSemesterLabel(`Year ${Math.floor(semesters.length / 2) + 1} - Semester ${(semesters.length % 2) + 1}`);
    setDraftCourses([
      { id: `row-${Date.now()}-1`, code: '', name: '', credit: '3', mark: '' },
      { id: `row-${Date.now()}-2`, code: '', name: '', credit: '3', mark: '' },
      { id: `row-${Date.now()}-3`, code: '', name: '', credit: '3', mark: '' },
      { id: `row-${Date.now()}-4`, code: '', name: '', credit: '2', mark: '' }
    ]);
  };

  const handleSaveDraftSemester = () => {
    const cleanLabel = semesterLabel.trim() || `Semester ${semesters.length + 1}`;
    const validCourses = [];

    for (const row of draftCourses) {
      const val = validateCourse(row);
      if (val.isEmptyRow) continue;
      if (!val.isValid) {
        showToast('Please fix highlighted course validation errors before saving.', 'error');
        return;
      }
      validCourses.push({
        id: row.id || `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: row.code?.trim().toUpperCase() || 'COURSE',
        name: row.name?.trim() || 'Untitled Course',
        credit: val.creditNum,
        mark: val.markNum
      });
    }

    if (validCourses.length === 0) {
      showToast('Enter at least one valid course with credit hours and mark (0–100).', 'error');
      return;
    }

    if (editingSemesterId) {
      setSemesters((prev) =>
        prev.map((sem) =>
          sem.id === editingSemesterId
            ? { ...sem, name: cleanLabel, courses: validCourses, updatedAt: new Date().toISOString() }
            : sem
        )
      );
      showToast(`Updated "${cleanLabel}" successfully.`, 'success');
      setEditingSemesterId(null);
    } else {
      const newSem = {
        id: `sem-${Date.now()}`,
        name: cleanLabel,
        createdAt: new Date().toISOString(),
        courses: validCourses
      };
      setSemesters((prev) => [...prev, newSem]);
      showToast(`Saved "${cleanLabel}" to your academic transcript.`, 'success');
      const nextCount = semesters.length + 1;
      setSemesterLabel(`Year ${Math.floor(nextCount / 2) + 1} - Semester ${(nextCount % 2) + 1}`);
    }

    setDraftCourses([
      { id: `row-${Date.now()}-1`, code: '', name: '', credit: '3', mark: '' },
      { id: `row-${Date.now()}-2`, code: '', name: '', credit: '3', mark: '' },
      { id: `row-${Date.now()}-3`, code: '', name: '', credit: '3', mark: '' }
    ]);
  };

  const handleLoadSemesterIntoCalculator = (sem) => {
    setEditingSemesterId(sem.id);
    setSemesterLabel(sem.name);
    setDraftCourses(
      sem.courses.map((c) => ({
        ...c,
        credit: String(c.credit),
        mark: String(c.mark)
      }))
    );
    setActiveTab('calculator');
    showToast(`Editing "${sem.name}" in Semester Calculator.`, 'info');
  };

  // ============================================================================
  // HANDLERS: NEXT-SEMESTER PROJECTOR
  // ============================================================================
  const handleAddProjectorRow = () => {
    setProjectorCourses((prev) => [
      ...prev,
      {
        id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: '',
        name: '',
        credit: '3',
        mark: ''
      }
    ]);
  };

  const handleUpdateProjectorRow = (id, field, value) => {
    setProjectorCourses((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveProjectorRow = (id) => {
    if (projectorCourses.length <= 1) {
      setProjectorCourses([{ id: `proj-${Date.now()}`, code: '', name: '', credit: '3', mark: '' }]);
      return;
    }
    setProjectorCourses((prev) => prev.filter((row) => row.id !== id));
  };

  const handleProjectorQuickAdjust = (delta) => {
    setProjectorCourses((prev) =>
      prev.map((row) => {
        if (row.mark === '' || row.mark === null) return row;
        const num = Number(row.mark);
        if (Number.isNaN(num)) return row;
        const adjusted = Math.max(0, Math.min(100, Number((num + delta).toFixed(2))));
        return { ...row, mark: String(adjusted) };
      })
    );
    showToast(
      `Adjusted all projected semester marks by ${delta > 0 ? `+${delta}` : delta}.`,
      'info'
    );
  };

  const handleFillProjectorFromSaved = () => {
    if (cumulativeMetrics.cumulativeCwa === null) {
      showToast('No saved semesters found to sync from.', 'error');
      return;
    }
    setProjectorPriorCwa(cumulativeMetrics.cumulativeCwa.toFixed(2));
    setProjectorPriorCredits(String(cumulativeMetrics.cumulativeCredits));
    showToast('Filled Current CWA & Credits from your saved transcript.', 'success');
  };

  const handleSaveProjectedSemesterToRecords = () => {
    const validCourses = [];
    for (const row of projectorCourses) {
      const val = validateCourse(row);
      if (val.isEmptyRow) continue;
      if (!val.isValid) {
        showToast('Fix highlighted course validation errors before saving.', 'error');
        return;
      }
      validCourses.push({
        id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: row.code?.trim().toUpperCase() || 'COURSE',
        name: row.name?.trim() || 'Projected Course',
        credit: val.creditNum,
        mark: val.markNum
      });
    }

    if (validCourses.length === 0) {
      showToast('Add at least one valid course to save this semester.', 'error');
      return;
    }

    const cleanLabel = projectorSemName.trim() || `Semester ${semesters.length + 1}`;
    const newSem = {
      id: `sem-${Date.now()}`,
      name: cleanLabel,
      createdAt: new Date().toISOString(),
      courses: validCourses
    };

    const priorCredits = Number(projectorPriorCredits);
    const priorCwa = Number(projectorPriorCwa);
    const priorRecord =
      semesters.length === 0 && priorCredits > 0
        ? {
            id: `sem-prior-${Date.now()}`,
            name: 'Prior Academic Record',
            createdAt: new Date().toISOString(),
            courses: [
              {
                id: `c-prior-${Date.now()}`,
                code: 'PRIOR-CWA',
                name: 'Previously completed coursework',
                credit: priorCredits,
                mark: priorCwa
              }
            ]
          }
        : null;

    setSemesters((prev) => [...prev, ...(priorRecord ? [priorRecord] : []), newSem]);
    showToast(`Saved "${cleanLabel}" to your academic transcript!`, 'success');
  };

  // ============================================================================
  // HANDLERS: CUMULATIVE SEMESTERS INLINE EDITING
  // ============================================================================
  const toggleSemesterAccordion = (id) => {
    setExpandedSemesterIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleInlineCourseUpdate = (semId, courseId, field, value) => {
    setSemesters((prev) =>
      prev.map((sem) => {
        if (sem.id !== semId) return sem;
        return {
          ...sem,
          courses: sem.courses.map((c) => (c.id === courseId ? { ...c, [field]: value } : c))
        };
      })
    );
  };

  const handleInlineAddCourse = (semId) => {
    setSemesters((prev) =>
      prev.map((sem) => {
        if (sem.id !== semId) return sem;
        return {
          ...sem,
          courses: [
            ...sem.courses,
            {
              id: `c-${Date.now()}`,
              code: 'NEW 101',
              name: 'New Course',
              credit: 3,
              mark: 70
            }
          ]
        };
      })
    );
    showToast('Added course row to semester.', 'info');
  };

  const handleInlineDeleteCourse = (semId, courseId) => {
    setSemesters((prev) =>
      prev.map((sem) => {
        if (sem.id !== semId) return sem;
        return {
          ...sem,
          courses: sem.courses.filter((c) => c.id !== courseId)
        };
      })
    );
    showToast('Course removed from semester.', 'info');
  };

  const handleDeleteSemester = (sem) => {
    setConfirmDialog({
      isOpen: true,
      title: `Delete "${sem.name}"?`,
      message:
        'This will permanently remove this semester and all of its courses from your Cumulative CWA calculation.',
      confirmLabel: 'Delete Semester',
      danger: true,
      onConfirm: () => {
        setSemesters((prev) => prev.filter((s) => s.id !== sem.id));
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showToast(`Deleted "${sem.name}".`, 'info');
      }
    });
  };

  // ============================================================================
  // HANDLERS: WHAT-IF SANDBOX
  // ============================================================================
  const handleSandboxMarkChange = (semId, courseId, newMark) => {
    setSandboxSemesters((prev) =>
      prev.map((sem) => {
        if (sem.id !== semId) return sem;
        return {
          ...sem,
          courses: sem.courses.map((c) => (c.id === courseId ? { ...c, mark: newMark } : c))
        };
      })
    );
  };

  const handleSandboxBoostAll = (delta) => {
    setSandboxSemesters((prev) =>
      prev.map((sem) => ({
        ...sem,
        courses: sem.courses.map((c) => {
          const num = Number(c.mark);
          if (Number.isNaN(num)) return c;
          const boosted = Math.max(0, Math.min(100, Number((num + delta).toFixed(2))));
          return { ...c, mark: boosted };
        })
      }))
    );
    showToast(`Applied ${delta > 0 ? `+${delta}` : delta} marks across all sandbox courses.`, 'info');
  };

  const handleSandboxBoostLowest = () => {
    // Find lowest 3 marks across sandbox and add +10 (capped at 100)
    const allCourses = [];
    sandboxSemesters.forEach((s) =>
      s.courses.forEach((c) => {
        const num = Number(c.mark);
        if (!Number.isNaN(num)) allCourses.push({ semId: s.id, courseId: c.id, mark: num });
      })
    );
    allCourses.sort((a, b) => a.mark - b.mark);
    const targetIds = new Set(allCourses.slice(0, 3).map((x) => `${x.semId}:${x.courseId}`));

    setSandboxSemesters((prev) =>
      prev.map((sem) => ({
        ...sem,
        courses: sem.courses.map((c) => {
          if (!targetIds.has(`${sem.id}:${c.id}`)) return c;
          return { ...c, mark: Math.min(100, Number((Number(c.mark) + 10).toFixed(2))) };
        })
      }))
    );
    showToast('Boosted your 3 lowest course marks by +10 (capped at 100).', 'info');
  };

  const handleCommitSandboxToRecords = () => {
    // Validate sandbox before committing
    for (const sem of sandboxSemesters) {
      for (const c of sem.courses) {
        const v = validateCourse(c);
        if (!v.isValid) {
          showToast('All sandbox marks and credits must be valid before saving.', 'error');
          return;
        }
      }
    }

    setConfirmDialog({
      isOpen: true,
      title: 'Overwrite Official Records with Sandbox?',
      message:
        'This will replace your saved semester marks with your simulated What-If marks. Are you sure?',
      confirmLabel: 'Save Sandbox Changes',
      danger: false,
      onConfirm: () => {
        const normalized = sandboxSemesters.map((sem) => ({
          ...sem,
          courses: sem.courses.map((c) => ({
            ...c,
            credit: Number(c.credit),
            mark: Number(c.mark)
          }))
        }));
        setSemesters(normalized);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showToast('Sandbox marks saved to your official academic records!', 'success');
      }
    });
  };

  // ============================================================================
  // HANDLERS: EXPORT, BACKUP, SAMPLE & RESET
  // ============================================================================
  const handleExportCSV = () => {
    if (semesters.length === 0) {
      showToast('No saved academic records to export.', 'error');
      return;
    }

    const rows = [
      ['Semester', 'Course Code', 'Course Name', 'Credit Hours', 'Mark (%)', 'Weighted Points']
    ];

    cumulativeMetrics.semesterBreakdown.forEach((sem) => {
      sem.courses.forEach((c) => {
        const v = validateCourse(c);
        if (v.isValid) {
          rows.push([
            `"${sem.name.replace(/"/g, '""')}"`,
            `"${(c.code || '').replace(/"/g, '""')}"`,
            `"${(c.name || '').replace(/"/g, '""')}"`,
            v.creditNum,
            v.markNum.toFixed(2),
            (v.creditNum * v.markNum).toFixed(2)
          ]);
        }
      });
      rows.push([
        `"${sem.name} Subtotal"`,
        '',
        '',
        sem.metrics.totalCredits,
        `Semester CWA: ${formatCWA(sem.metrics.cwa)}`,
        sem.metrics.totalWeightedMarks.toFixed(2)
      ]);
    });

    rows.push([]);
    rows.push([
      'CUMULATIVE TOTAL',
      '',
      '',
      cumulativeMetrics.cumulativeCredits,
      `Cumulative CWA: ${formatCWA(cumulativeMetrics.cumulativeCwa)}`,
      cumulativeMetrics.cumulativeWeightedMarks.toFixed(2)
    ]);

    const csvContent = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `CWA_Calculator_Transcript_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded CSV transcript report.', 'success');
  };

  const handleExportJSON = () => {
    const payload = {
      app: 'CWA Calculator',
      version: 1,
      exportedAt: new Date().toISOString(),
      semesters,
      classificationBounds,
      showClassificationOnDashboard
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cwa-calculator-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Exported JSON backup file.', 'success');
  };

  const handleImportJSON = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        if (!Array.isArray(parsed.semesters)) {
          throw new Error('Invalid backup format');
        }
        setSemesters(parsed.semesters);
        if (Array.isArray(parsed.classificationBounds)) {
          setClassificationBounds(parsed.classificationBounds);
        }
        showToast(`Imported ${parsed.semesters.length} semester(s) from backup.`, 'success');
      } catch (err) {
        showToast('Invalid JSON backup file selected.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleLoadSampleTranscript = () => {
    const sample = createSampleTranscript();
    setSemesters(sample);
    setExpandedSemesterIds({ [sample[0].id]: true });
    showToast('Loaded sample academic transcript (3 semesters).', 'success');
  };

  const handleResetAllData = () => {
    setConfirmDialog({
      isOpen: true,
      title: 'Reset All Academic Records?',
      message:
        'This will permanently erase all saved semesters, courses, and custom settings from this device. Export a CSV or JSON backup first if you want to keep a copy.',
      confirmLabel: 'Reset Everything',
      danger: true,
      onConfirm: () => {
        setSemesters([]);
        setClassificationBounds([]);
        setShowClassificationOnDashboard(false);
        setTargetManuallyEdited(false);
        localStorage.removeItem(STORAGE_KEY);
        handleClearDraftForm();
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showToast('All local academic records have been cleared.', 'info');
      }
    });
  };

  const handleInstallPWA = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      showToast('CWA Calculator installed!', 'success');
    }
    setDeferredInstallPrompt(null);
  };

  // ============================================================================
  // NAVIGATION CONFIGURATION
  // ============================================================================
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'calculator', label: 'Semester Calculator', icon: Calculator },
    { id: 'projector', label: 'Next-Sem Projector', icon: Compass },
    { id: 'cumulative', label: 'Cumulative CWA', icon: Layers },
    { id: 'tracker', label: 'Performance Tracker', icon: TrendingUp },
    { id: 'target', label: 'Target Calculator', icon: Target },
    { id: 'whatif', label: 'What-If Analysis', icon: Sliders },
    { id: 'settings', label: 'Settings & Export', icon: Settings }
  ];

  // If user switched to Landing Page view
  if (viewMode === 'landing') {
    return (
      <LandingView
        hasSavedData={semesters.length > 0}
        cumulativeCwa={cumulativeMetrics.cumulativeCwa}
        onEnterApp={(targetTab) => {
          setActiveTab(targetTab || 'dashboard');
          setViewMode('workspace');
        }}
      />
    );
  }

  // Target Calculator computed output
  const targetResult = calculateTargetRequirement(targetInputs);

  // Chart Data for Performance Tracker & Dashboard
  const chartData = cumulativeMetrics.semesterBreakdown
    .filter((s) => s.metrics.cwa !== null)
    .map((s, idx) => ({
      name: s.name,
      shortName: `Sem ${idx + 1}`,
      semesterCwa: Number(s.metrics.cwa.toFixed(2)),
      cumulativeCwa: Number(s.runningCumulativeCwa.toFixed(2)),
      credits: s.metrics.totalCredits
    }));

  return (
    <div className="print-root min-h-screen bg-[#F8F0E5] text-[#082052] flex flex-col md:flex-row font-sans">
      {/* Print-specific CSS */}
      <style>{`
        .print-report { display: none; }
        @media print {
          @page { size: A4 portrait; margin: 14mm; }
          .no-print { display: none !important; }
          .print-root > :not(.print-report):not(style) { display: none !important; }
          html, body { background: #ffffff !important; color: #111827 !important; }
          body { margin: 0 !important; }
          .print-report {
            display: block !important;
            color: #111827 !important;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 9pt;
            line-height: 1.4;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .print-report h1 { margin: 0 0 4pt; font-size: 20pt; }
          .print-report h2 { margin: 14pt 0 6pt; font-size: 12pt; break-after: avoid; }
          .report-header { border-bottom: 2px solid #1e3a8a; padding-bottom: 10pt; }
          .report-kicker { margin: 0 0 4pt; color: #1e3a8a; font-weight: 700; text-transform: uppercase; }
          .report-meta, .report-note { color: #475569; }
          .report-summary-table, .report-course-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 6pt;
          }
          .report-summary-table th, .report-summary-table td,
          .report-course-table th, .report-course-table td {
            border: 1px solid #cbd5e1;
            padding: 5pt 6pt;
            vertical-align: top;
          }
          .report-summary-table th, .report-course-table thead th {
            background: #f1f5f9 !important;
            text-align: left;
          }
          .report-course-table th:nth-child(n+4), .report-course-table td:nth-child(n+4) {
            text-align: right;
            white-space: nowrap;
          }
          .report-course-table th:last-child, .report-course-table td:last-child {
            text-align: left;
            white-space: normal;
          }
          .report-course-table thead { display: table-header-group; }
          .report-course-table tr { break-inside: avoid; page-break-inside: avoid; }
          .report-semester-heading {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            gap: 12pt;
          }
          .report-semester-heading h2 { margin-bottom: 0; }
          .report-semester-cwa { font-weight: 700; white-space: nowrap; }
          .report-subtotal { font-weight: 700; background: #f8fafc !important; }
          .report-excluded { color: #9f1239; font-weight: 700; }
          .report-footer { margin-top: 18pt; border-top: 1px solid #cbd5e1; padding-top: 7pt; }
        }
      `}</style>

      <section className="print-report" aria-label="Academic performance report">
        <header className="report-header">
          <p className="report-kicker">CWA Calculator</p>
          <h1>Academic Performance &amp; CWA Summary Report</h1>
          <p className="report-meta">Generated: {reportDate || '—'}</p>
        </header>

        <section className="report-summary">
          <h2>Overall Academic Summary</h2>
          <table className="report-summary-table">
            <tbody>
              <tr>
                <th scope="row">Cumulative CWA</th>
                <td>{cumulativeMetrics.cumulativeCwa !== null ? formatCWA(cumulativeMetrics.cumulativeCwa) : '—'}</td>
                <th scope="row">Total credits</th>
                <td>{cumulativeMetrics.cumulativeCredits}</td>
              </tr>
              <tr>
                <th scope="row">Weighted points</th>
                <td>{cumulativeMetrics.cumulativeWeightedMarks.toFixed(2)}</td>
                <th scope="row">Semesters with valid courses</th>
                <td>{cumulativeMetrics.completedSemestersCount}</td>
              </tr>
              <tr>
                <th scope="row">Valid courses</th>
                <td>{cumulativeMetrics.totalValidCourses}</td>
                <th scope="row">Classification</th>
                <td>{matchedClassification?.label || 'No matching classification'}</td>
              </tr>
            </tbody>
          </table>
          <p className="report-note">
            Cumulative CWA is calculated as total credit-weighted marks divided by total credits.
          </p>
        </section>

        <section className="report-records">
          <h2>Semester and Course Records</h2>
          {cumulativeMetrics.semesterBreakdown.length === 0 ? (
            <p>No saved semester records are available.</p>
          ) : (
            cumulativeMetrics.semesterBreakdown.map((semester, semesterIndex) => {
              const courses = (semester.courses || []).filter(
                (course) => !validateCourse(course).isEmptyRow
              );

              return (
                <section className="report-semester" key={semester.id || semesterIndex}>
                  <div className="report-semester-heading">
                    <h2>{semester.name || `Semester ${semesterIndex + 1}`}</h2>
                    <span className="report-semester-cwa">
                      Semester CWA: {semester.metrics.cwa !== null ? formatCWA(semester.metrics.cwa) : '—'}
                    </span>
                  </div>
                  <table className="report-course-table">
                    <thead>
                      <tr>
                        <th scope="col">Course code</th>
                        <th scope="col">Course name</th>
                        <th scope="col">Credits</th>
                        <th scope="col">Mark</th>
                        <th scope="col">Weighted points</th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {courses.length === 0 ? (
                        <tr>
                          <td colSpan={6}>No course records in this semester.</td>
                        </tr>
                      ) : (
                        courses.map((course, courseIndex) => {
                          const validation = validateCourse(course);
                          return (
                            <tr key={course.id || `${semester.id}-${courseIndex}`}>
                              <td>{course.code || '—'}</td>
                              <td>{course.name || 'Unnamed course'}</td>
                              <td>{course.credit !== '' && course.credit != null ? course.credit : '—'}</td>
                              <td>
                                {validation.isValid
                                  ? validation.markNum.toFixed(2)
                                  : course.mark !== '' && course.mark != null
                                    ? course.mark
                                    : '—'}
                              </td>
                              <td>
                                {validation.isValid
                                  ? (validation.creditNum * validation.markNum).toFixed(2)
                                  : '—'}
                              </td>
                              <td className={validation.isValid ? '' : 'report-excluded'}>
                                {validation.isValid ? 'Included in CWA' : 'Excluded: incomplete/invalid'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                      <tr className="report-subtotal">
                        <td colSpan={2}>Semester subtotal</td>
                        <td>{semester.metrics.totalCredits}</td>
                        <td>—</td>
                        <td>{semester.metrics.totalWeightedMarks.toFixed(2)}</td>
                        <td>{semester.metrics.validCourseCount} valid course(s)</td>
                      </tr>
                    </tbody>
                  </table>
                </section>
              );
            })
          )}
        </section>

        <footer className="report-footer">
          <p className="report-note">
            This report reflects the academic records saved in this calculator and is not an official transcript.
          </p>
        </footer>
      </section>

      {isMobileSidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setIsMobileSidebarOpen(false)}
          className="no-print fixed inset-0 z-40 bg-slate-950/60 md:hidden"
        />
      )}

      {/* ====================================================================
          RESPONSIVE SIDEBAR NAVIGATION
         ==================================================================== */}
      <aside
        id="primary-navigation"
        aria-label="Primary navigation"
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-[#082052] text-white border-r border-slate-800 transition-transform duration-300 ease-in-out md:z-30 md:w-68 md:max-w-none md:translate-x-0 md:flex lg:w-72 ${
          isMobileSidebarOpen
            ? 'translate-x-0 visible'
            : '-translate-x-full invisible md:translate-x-0 md:visible'
        }`}
      >
        {/* Brand Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <button
            onClick={() => {
              setViewMode('landing');
              setIsMobileSidebarOpen(false);
            }}
            className="flex items-center gap-3 text-left group"
            title="View Landing Page"
          >
            <div className="w-10 h-10 rounded-xl bg-[#F8F0E5] flex items-center justify-center text-[#082052] shadow-md group-hover:scale-105 transition-transform">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight block leading-tight">
                CWA Calculator
              </span>
              <span className="text-xs font-semibold text-[#F8F0E5] tracking-wider uppercase">
                Calculate. Track. Improve.
              </span>
            </div>
          </button>
        </div>

        {/* Live Cumulative CWA Pill in Sidebar */}
        <div className="mx-4 mt-4 p-4 rounded-2xl bg-gradient-to-br from-[#082052] to-slate-900 border border-[#F8F0E5]/20">
          <div className="flex items-center justify-between text-xs text-[#F8F0E5] font-medium">
            <span>Cumulative CWA</span>
            <span className="tabular-nums">{cumulativeMetrics.cumulativeCredits} Credits</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white tabular-nums">
              {cumulativeMetrics.cumulativeCwa !== null
                ? formatCWA(cumulativeMetrics.cumulativeCwa)
                : '—'}
            </span>
            {cumulativeMetrics.latestTrendDelta !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full tabular-nums ${
                  cumulativeMetrics.latestTrendDelta >= 0
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {cumulativeMetrics.latestTrendDelta >= 0 ? '+' : ''}
                {cumulativeMetrics.latestTrendDelta.toFixed(2)}
              </span>
            )}
          </div>
          {matchedClassification && (
            <div className="mt-1">
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${getClassificationBadgeClasses(
                  matchedClassification.label
                )}`}
              >
                {matchedClassification.label}
              </span>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="Application sections" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? 'bg-[#F8F0E5] text-[#082052] shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className={`w-4.5 h-4.5 shrink-0 ${active ? 'text-[#082052]' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-800 space-y-2">
          {deferredInstallPrompt && (
            <button
              onClick={handleInstallPWA}
              className="w-full py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Smartphone className="w-4 h-4" />
              Install App (PWA)
            </button>
          )}
          <button
            onClick={() => {
              setViewMode('landing');
              setIsMobileSidebarOpen(false);
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Overview / Landing Page
          </button>
        </div>
      </aside>

      {/* ====================================================================
          MOBILE TOP HEADER
         ==================================================================== */}
      <header className="no-print md:hidden sticky top-0 z-30 bg-[#082052] text-white px-3 h-15 flex items-center gap-2 border-b border-slate-800 shadow-sm">
        <button
          type="button"
          onClick={() => setIsMobileSidebarOpen((open) => !open)}
          aria-label={isMobileSidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isMobileSidebarOpen}
          aria-controls="primary-navigation"
          className="shrink-0 p-2 rounded-lg text-slate-200 hover:bg-slate-800"
        >
          {isMobileSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>

        <button
          onClick={() => setViewMode('landing')}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <div className="w-8 h-8 shrink-0 rounded-xl bg-[#F8F0E5] flex items-center justify-center text-[#082052]">
            <GraduationCap className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <span className="font-extrabold text-xs sm:text-sm block leading-tight truncate">
              CWA Calculator
            </span>
            <span className="hidden sm:block text-xs text-[#F8F0E5] font-semibold uppercase tracking-wider truncate">
              Calculate. Track. Improve.
            </span>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <div className="px-2 py-1 rounded-lg bg-[#082052] border border-[#F8F0E5]/30 text-right">
            <span className="text-xs uppercase text-[#F8F0E5] block leading-none">CWA</span>
            <span className="text-sm font-extrabold tabular-nums text-white">
              {cumulativeMetrics.cumulativeCwa !== null
                ? formatCWA(cumulativeMetrics.cumulativeCwa)
                : '—'}
            </span>
          </div>
          <button
            onClick={() => {
              setActiveTab('settings');
              setIsMobileSidebarOpen(false);
            }}
            aria-label="Settings"
            className={`p-2 rounded-lg transition-colors ${
              activeTab === 'settings'
                ? 'bg-[#F8F0E5] text-[#082052]'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <Settings className="w-4.5 h-4.5" />
          </button>
        </div>
      </header>

      {/* ====================================================================
          MAIN CONTENT AREA
         ==================================================================== */}
      <main className="flex-1 md:pl-68 lg:pl-72 pb-8 md:pb-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {/* ================================================================
              TAB 1: DASHBOARD
             ================================================================ */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Welcome Banner */}
              <div className="rounded-2xl bg-gradient-to-r from-[#082052] via-[#082052] to-[#082052] text-white p-6 sm:p-8 shadow-md">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                  <div>
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-[#F8F0E5] text-xs font-semibold mb-3">
                      <Award className="w-3.5 h-3.5" />
                      Student Academic Dashboard
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-white">
                      {semesters.length === 0 ? 'Welcome' : 'Welcome back'}
                    </h1>
                    <p className="mt-1.5 text-sm sm:text-base text-slate-200 max-w-2xl">
                      {semesters.length > 0
                        ? `You have completed ${cumulativeMetrics.completedSemestersCount} semester(s) totaling ${cumulativeMetrics.cumulativeCredits} credit hours.`
                        : 'Start by calculating a semester or loading the sample transcript.'}
                    </p>
                  </div>

                  <div className="no-print flex flex-wrap items-center gap-3 shrink-0">
                    <button
                      onClick={() => setActiveTab('calculator')}
                      className="px-5 py-3 rounded-xl bg-[#F8F0E5] hover:brightness-95 text-[#082052] font-bold text-sm flex items-center gap-2 shadow-sm transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      New Semester
                    </button>
                    <button
                      onClick={() => setActiveTab('projector')}
                      className="px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-[#F8F0E5]/35 font-semibold text-sm flex items-center gap-2 transition-colors"
                    >
                      <Compass className="w-4 h-4 text-[#F8F0E5]" />
                      Project Next Sem
                    </button>
                    <button
                      onClick={() => setActiveTab('target')}
                      className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-semibold text-sm flex items-center gap-2 transition-colors"
                    >
                      <Target className="w-4 h-4 text-sky-300" />
                      Set CWA Target
                    </button>
                  </div>
                </div>
              </div>

              {/* Empty State Callout Banner */}
              {semesters.length === 0 && (
                <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="p-3 rounded-xl bg-[#F8F0E5] text-[#082052] shrink-0">
                      <BookOpen className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                        Your Academic Record is Currently Empty
                      </h2>
                      <p className="text-sm text-slate-600 mt-0.5">
                        Add your actual courses in the Semester Calculator, or load a sample 3-semester academic transcript to test charts and projections.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto">
                    <button
                      onClick={handleLoadSampleTranscript}
                      className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors"
                    >
                      Load Sample Transcript
                    </button>
                    <button
                      onClick={() => setActiveTab('calculator')}
                      className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-[#082052] hover:brightness-110 text-white text-xs font-bold transition-colors"
                    >
                      Enter Courses
                    </button>
                  </div>
                </div>
              )}

              {/* 7 Summary KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Prominent Cumulative CWA Card */}
                <div className="sm:col-span-2 bg-white rounded-2xl p-6 border-2 border-[#082052]/20 shadow-xs flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-[#082052]">
                      Current Cumulative CWA
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#082052] tabular-nums">
                      {cumulativeMetrics.cumulativeCwa !== null
                        ? formatCWA(cumulativeMetrics.cumulativeCwa)
                        : '0.00'}
                    </span>
                    <span className="text-sm font-medium text-slate-500">/ 100.00</span>
                    {matchedClassification && (
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${getClassificationBadgeClasses(
                          matchedClassification.label
                        )}`}
                      >
                        {matchedClassification.label}
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-xs text-slate-600 tabular-nums">
                    Total Weighted Points: {cumulativeMetrics.cumulativeWeightedMarks.toFixed(2)} ÷{' '}
                    {cumulativeMetrics.cumulativeCredits} Credits
                  </p>
                </div>

                {/* 2. Most Recent Semester CWA */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Most Recent Semester
                  </span>
                  <div className="mt-2">
                    <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#082052] tabular-nums">
                      {cumulativeMetrics.mostRecentSemester
                        ? formatCWA(cumulativeMetrics.mostRecentSemester.metrics.cwa)
                        : '—'}
                    </span>
                    <p className="mt-1 text-xs font-medium text-slate-600 truncate">
                      {cumulativeMetrics.mostRecentSemester
                        ? cumulativeMetrics.mostRecentSemester.name
                        : 'No semester saved yet'}
                    </p>
                  </div>
                </div>

                {/* 3. Total Credit Hours Completed */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Credit Hours Completed
                  </span>
                  <div className="mt-2">
                    <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#082052] tabular-nums">
                      {cumulativeMetrics.cumulativeCredits}
                    </span>
                    <p className="mt-1 text-xs font-medium text-slate-600 tabular-nums">
                      Across {cumulativeMetrics.totalValidCourses} courses
                    </p>
                  </div>
                </div>

                {/* 4. Semesters Completed */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Semesters Completed
                  </span>
                  <div className="mt-2">
                    <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#082052] tabular-nums">
                      {cumulativeMetrics.completedSemestersCount}
                    </span>
                    <p className="mt-1 text-xs font-medium text-slate-600">
                      Recorded academic terms
                    </p>
                  </div>
                </div>

                {/* 5. Academic Performance Trend */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Performance Trend
                  </span>
                  <div className="mt-2">
                    {cumulativeMetrics.latestTrendDelta === null ? (
                      <>
                        <span className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-300 bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-800">
                          <Minus className="h-4 w-4 shrink-0 text-slate-600" />
                          <span className="text-xs font-semibold">Baseline</span>
                        </span>
                        <p className="mt-1 text-xs text-slate-600">
                          Add 2+ semesters to track delta
                        </p>
                      </>
                    ) : cumulativeMetrics.latestTrendDelta > 0.005 ? (
                      <>
                        <span className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-300 bg-emerald-100 px-3 py-1.5 text-sm font-bold text-emerald-900">
                          <ArrowUpRight className="h-4 w-4 shrink-0" />
                          <span className="tabular-nums">
                            +{cumulativeMetrics.latestTrendDelta.toFixed(2)}
                          </span>
                          <span className="text-xs font-semibold">Improving</span>
                        </span>
                        <p className="mt-1 text-xs text-slate-600">
                          Up vs. previous semester
                        </p>
                      </>
                    ) : cumulativeMetrics.latestTrendDelta < -0.005 ? (
                      <>
                        <span className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border border-rose-300 bg-rose-100 px-3 py-1.5 text-sm font-bold text-rose-900">
                          <ArrowDownRight className="h-4 w-4 shrink-0" />
                          <span className="tabular-nums">
                            {cumulativeMetrics.latestTrendDelta.toFixed(2)}
                          </span>
                          <span className="text-xs font-semibold">Declining</span>
                        </span>
                        <p className="mt-1 text-xs text-slate-600">
                          Down vs. previous semester
                        </p>
                      </>
                    ) : (
                      <>
                        <span className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-300 bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-800">
                          <Minus className="h-4 w-4 shrink-0 text-slate-600" />
                          <span className="tabular-nums">0.00</span>
                          <span className="text-xs font-semibold">Steady</span>
                        </span>
                        <p className="mt-1 text-xs text-slate-600">
                          Unchanged vs. previous semester
                        </p>
                      </>
                    )}
                  </div>
                </div>

                {/* 6. Highest Semester CWA */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Highest Semester CWA
                  </span>
                  <div className="mt-2">
                    <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-emerald-700 tabular-nums">
                      {cumulativeMetrics.highestSemester
                        ? formatCWA(cumulativeMetrics.highestSemester.metrics.cwa)
                        : '—'}
                    </span>
                    <p className="mt-1 text-xs font-medium text-slate-600 truncate">
                      {cumulativeMetrics.highestSemester
                        ? cumulativeMetrics.highestSemester.name
                        : 'No data yet'}
                    </p>
                  </div>
                </div>

                {/* 7. Lowest Semester CWA */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Lowest Semester CWA
                  </span>
                  <div className="mt-2">
                    <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-amber-700 tabular-nums">
                      {cumulativeMetrics.lowestSemester
                        ? formatCWA(cumulativeMetrics.lowestSemester.metrics.cwa)
                        : '—'}
                    </span>
                    <p className="mt-1 text-xs font-medium text-slate-500 truncate">
                      {cumulativeMetrics.lowestSemester
                        ? cumulativeMetrics.lowestSemester.name
                        : 'No data yet'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Embedded Mini Performance Trend Chart & Recent Semesters */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                        CWA Progression Overview
                      </h2>
                      <p className="text-xs text-slate-500">
                        Semester CWA vs. Running Cumulative CWA
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveTab('tracker')}
                      className="text-xs font-bold text-[#082052] hover:underline"
                    >
                      Full Tracker →
                    </button>
                  </div>

                  {chartData.length > 0 ? (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="shortName" tick={{ fontSize: 12, fill: '#475569' }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#475569' }} />
                          <Tooltip
                            contentStyle={{
                              borderRadius: '12px',
                              border: '1px solid #CBD5E1',
                              fontSize: '12px'
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Line
                            type="monotone"
                            dataKey="semesterCwa"
                            name="Semester CWA"
                            stroke="#0284C7"
                            strokeWidth={2.5}
                            dot={{ r: 4 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="cumulativeCwa"
                            name="Cumulative CWA"
                            stroke="#082052"
                            strokeWidth={3}
                            dot={{ r: 5 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-64 flex flex-col items-center justify-center text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 p-4">
                      <TrendingUp className="w-8 h-8 text-slate-400 mb-2" />
                      <p className="text-sm font-semibold text-slate-700">No Trend Data Yet</p>
                      <p className="text-xs text-slate-500 mt-1 max-w-xs">
                        Save at least one semester to visualize your academic performance curve.
                      </p>
                    </div>
                  )}
                </div>

                {/* Recent Semesters List */}
                <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs flex flex-col">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">Recorded Semesters</h2>
                    <button
                      onClick={() => setActiveTab('cumulative')}
                      className="text-xs font-bold text-[#082052] hover:underline"
                    >
                      Manage All →
                    </button>
                  </div>

                  {cumulativeMetrics.semesterBreakdown.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
                      <p className="text-sm text-slate-500">No semesters recorded yet.</p>
                      <button
                        onClick={() => setActiveTab('calculator')}
                        className="mt-3 px-4 py-2 rounded-xl bg-[#082052] text-white text-xs font-bold"
                      >
                        Calculate First Semester
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 flex-1 overflow-y-auto">
                      {cumulativeMetrics.semesterBreakdown
                        .slice()
                        .reverse()
                        .map((sem) => (
                          <div
                            key={sem.id}
                            className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#082052] truncate">{sem.name}</p>
                              <p className="text-xs text-slate-500 tabular-nums">
                                {sem.metrics.validCourseCount} courses • {sem.metrics.totalCredits}{' '}
                                credits
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-base font-extrabold text-[#082052] tabular-nums block">
                                {formatCWA(sem.metrics.cwa)}
                              </span>
                              <span className="text-xs text-slate-500 tabular-nums">
                                Cum: {formatCWA(sem.runningCumulativeCwa)}
                              </span>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 2: SEMESTER CWA CALCULATOR
             ================================================================ */}
          {activeTab === 'calculator' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-slate-900">
                    {editingSemesterId ? 'Edit Saved Semester' : 'Semester CWA Calculator'}
                  </h1>
                  <p className="text-sm text-slate-600">
                    Enter course credit hours and marks (0–100). Weighted points and Semester CWA update instantaneously.
                  </p>
                </div>
                {editingSemesterId && (
                  <button
                    onClick={handleClearDraftForm}
                    className="px-4 py-2 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold hover:bg-amber-200 self-start"
                  >
                    Cancel Edit Mode
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                {/* Course Entry Table / Form */}
                <div className="lg:col-span-2 bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-5">
                  <div>
                    <label
                      htmlFor="semester-label-input"
                      className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                    >
                      Semester Label / Academic Period
                    </label>
                    <input
                      id="semester-label-input"
                      type="text"
                      value={semesterLabel}
                      onChange={(e) => setSemesterLabel(e.target.value)}
                      placeholder="e.g., Year 1 - Semester 1"
                      className="w-full sm:max-w-md px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                    />
                  </div>

                  {/* Desktop Table Header */}
                  <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <div className="col-span-3">Course Code</div>
                    <div className="col-span-4">Course Title</div>
                    <div className="col-span-2">Credits</div>
                    <div className="col-span-2">Mark (0–100)</div>
                    <div className="col-span-1 text-right">Del</div>
                  </div>

                  {/* Course Rows */}
                  <div className="space-y-3">
                    {draftCourses.map((row, index) => {
                      const val = validateCourse(row);
                      const weighted = val.isValid
                        ? (val.creditNum * val.markNum).toFixed(2)
                        : '—';

                      return (
                        <div
                          key={row.id}
                          className="p-3.5 sm:p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/90 space-y-2.5 sm:space-y-0"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-3 items-center">
                            {/* Course Code */}
                            <div className="sm:col-span-3">
                              <label className="sm:hidden text-xs font-bold text-slate-500 block mb-1">
                                Course #{index + 1} Code
                              </label>
                              <input
                                type="text"
                                value={row.code}
                                onChange={(e) =>
                                  handleUpdateDraftRow(row.id, 'code', e.target.value)
                                }
                                placeholder="MATH 151"
                                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm font-semibold uppercase text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                              />
                            </div>

                            {/* Course Name */}
                            <div className="sm:col-span-4">
                              <label className="sm:hidden text-xs font-bold text-slate-500 block mb-1">
                                Course Name
                              </label>
                              <input
                                type="text"
                                value={row.name}
                                onChange={(e) =>
                                  handleUpdateDraftRow(row.id, 'name', e.target.value)
                                }
                                placeholder="Algebra & Trigonometry"
                                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                              />
                            </div>

                            {/* Credits & Mark side-by-side on mobile */}
                            <div className="grid grid-cols-2 sm:contents gap-2.5">
                              <div className="sm:col-span-2">
                                <label className="sm:hidden text-xs font-bold text-slate-500 block mb-1">
                                  Credit Hours
                                </label>
                                <input
                                  type="number"
                                  min="0.5"
                                  step="0.5"
                                  value={row.credit}
                                  onChange={(e) =>
                                    handleUpdateDraftRow(row.id, 'credit', e.target.value)
                                  }
                                  placeholder="3"
                                  className={`w-full px-3 py-2 rounded-lg bg-white border text-sm font-bold tabular-nums focus:outline-none focus:ring-2 ${
                                    val.errors?.credit
                                      ? 'border-rose-500 focus:ring-rose-500 text-rose-700'
                                      : 'border-slate-300 focus:ring-[#082052] text-[#082052]'
                                  }`}
                                />
                              </div>

                              <div className="sm:col-span-2">
                                <label className="sm:hidden text-xs font-bold text-slate-500 block mb-1">
                                  Mark (0–100)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  value={row.mark}
                                  onChange={(e) =>
                                    handleUpdateDraftRow(row.id, 'mark', e.target.value)
                                  }
                                  placeholder="75"
                                  className={`w-full px-3 py-2 rounded-lg bg-white border text-sm font-bold tabular-nums focus:outline-none focus:ring-2 ${
                                    val.errors?.mark
                                      ? 'border-rose-500 focus:ring-rose-500 text-rose-700'
                                      : 'border-slate-300 focus:ring-[#082052] text-[#082052]'
                                  }`}
                                />
                              </div>
                            </div>

                            {/* Delete Button */}
                            <div className="sm:col-span-1 flex items-center justify-between sm:justify-end">
                              <span className="sm:hidden text-xs font-semibold text-slate-500 tabular-nums">
                                Weighted: {weighted}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveDraftRow(row.id)}
                                aria-label="Remove course"
                                className="p-2 rounded-lg hover:bg-rose-50 text-slate-400"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Row Sub-footer: Weighted Points + Inline Validation Errors */}
                          <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1 text-xs">
                            <div className="flex items-center gap-3">
                              {val.errors?.credit && (
                                <span className="text-rose-600 font-semibold flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  {val.errors.credit}
                                </span>
                              )}
                              {val.errors?.mark && (
                                <span className="text-rose-600 font-semibold flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  {val.errors.mark}
                                </span>
                              )}
                            </div>
                            <span className="hidden sm:inline text-slate-500 tabular-nums ml-auto">
                              Weighted Marks:{' '}
                              <strong className="text-slate-800">{weighted}</strong>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={handleAddDraftRow}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#082052] font-bold text-sm flex items-center gap-2 transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      Add Course
                    </button>

                    <button
                      type="button"
                      onClick={handleClearDraftForm}
                      className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-sm flex items-center gap-2 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Clear Form
                    </button>
                  </div>
                </div>

                {/* Live Semester Summary Card */}
                <div className="bg-[#082052] text-white rounded-2xl p-6 shadow-lg sticky top-20 space-y-6">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#F8F0E5]">
                      Live Semester Result
                    </span>
                    <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 mt-0.5 truncate">
                      {semesterLabel || 'Current Semester'}
                    </h2>
                  </div>

                  <div className="p-5 rounded-2xl bg-[#082052]/70 border border-[#F8F0E5]/30 text-center">
                    <span className="text-xs uppercase tracking-wider text-[#F8F0E5] font-semibold">
                      Semester CWA
                    </span>
                    <div className="mt-1 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-white">
                      {draftMetrics.cwa !== null ? formatCWA(draftMetrics.cwa) : '0.00'}
                    </div>
                  </div>

                  <div className="space-y-3 text-sm">
                    <div className="flex items-center justify-between py-2 border-b border-slate-800">
                      <span className="text-slate-400">Valid Courses</span>
                      <span className="font-bold tabular-nums">
                        {draftMetrics.validCourseCount}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2 border-b border-slate-800">
                      <span className="text-slate-400">Total Credit Hours</span>
                      <span className="font-bold tabular-nums">{draftMetrics.totalCredits}</span>
                    </div>
                    <div className="flex items-center justify-between py-2 border-b border-slate-800">
                      <span className="text-slate-400">Total Weighted Marks</span>
                      <span className="font-bold tabular-nums">
                        {draftMetrics.totalWeightedMarks.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {draftMetrics.invalidCourseCount > 0 && (
                    <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-800 text-xs text-rose-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        {draftMetrics.invalidCourseCount} incomplete/invalid course row(s) are currently excluded from the calculation.
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleSaveDraftSemester}
                    className="w-full py-3.5 px-5 rounded-xl bg-[#F8F0E5] hover:brightness-95 text-[#082052] font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-colors"
                  >
                    <Save className="w-4.5 h-4.5" />
                    {editingSemesterId ? 'Update Saved Semester' : 'Save Semester to Record'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 2B: NEXT-SEMESTER CWA PROJECTOR (CURRENT CWA + 1 NEW SEM)
             ================================================================ */}
          {activeTab === 'projector' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold mb-1.5">
                    <Compass className="w-3.5 h-3.5" />
                    Continuing Student Quick Projector
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-slate-900">
                    Next-Semester CWA Projector
                  </h1>
                  <p className="text-sm text-slate-600">
                    Already know your current CWA and total credit hours from your portal? Enter them below and add one semester of courses to see your exact new Cumulative CWA.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                {/* Left 2 Columns: Prior Standing + New Semester Courses */}
                <div className="lg:col-span-2 space-y-6">
                  {/* Step 1: Prior Academic Standing Card */}
                  <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-[#082052]">
                          Step 1 • Your Current Standing
                        </span>
                        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                          Current Cumulative CWA &amp; Total Credit Hours
                        </h2>
                      </div>

                      {cumulativeMetrics.cumulativeCwa !== null && (
                        <button
                          type="button"
                          onClick={handleFillProjectorFromSaved}
                          className="px-3 py-1.5 rounded-xl bg-[#F8F0E5] hover:brightness-95 text-[#082052] text-xs font-bold transition-colors"
                        >
                          Fill from Saved Records ({formatCWA(cumulativeMetrics.cumulativeCwa)})
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="proj-prior-cwa"
                          className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                        >
                          Current Cumulative CWA (0–100)
                        </label>
                        <input
                          id="proj-prior-cwa"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={projectorPriorCwa}
                          onChange={(e) => setProjectorPriorCwa(e.target.value)}
                          placeholder="e.g., 67.45"
                          className="w-full px-4 py-3 rounded-xl border border-slate-300 text-lg font-extrabold tabular-nums text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="proj-prior-credits"
                          className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                        >
                          Total Credit Hours Completed
                        </label>
                        <input
                          id="proj-prior-credits"
                          type="number"
                          min="0"
                          step="1"
                          value={projectorPriorCredits}
                          onChange={(e) => setProjectorPriorCredits(e.target.value)}
                          placeholder="e.g., 54"
                          className="w-full px-4 py-3 rounded-xl border border-slate-300 text-lg font-extrabold tabular-nums text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                        />
                      </div>
                    </div>

                    {projectorPriorCwa !== '' &&
                      projectorPriorCredits !== '' &&
                      !Number.isNaN(Number(projectorPriorCwa)) &&
                      !Number.isNaN(Number(projectorPriorCredits)) && (
                        <p className="text-xs text-slate-500 tabular-nums bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200/80">
                          Prior Accumulated Weighted Points:{' '}
                          <strong className="text-slate-800">
                            {(Number(projectorPriorCwa) * Number(projectorPriorCredits)).toFixed(2)}
                          </strong>{' '}
                          ({Number(projectorPriorCwa).toFixed(2)} × {Number(projectorPriorCredits)}{' '}
                          credits)
                        </p>
                      )}
                  </div>

                  {/* Step 2: Add New Semester Courses */}
                  <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-[#082052]">
                          Step 2 • New / Upcoming Semester
                        </span>
                        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                          Enter Your Courses &amp; Expected Marks
                        </h2>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleProjectorQuickAdjust(-5)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                        >
                          -5 All Marks
                        </button>
                        <button
                          type="button"
                          onClick={() => handleProjectorQuickAdjust(5)}
                          className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold"
                        >
                          +5 All Marks
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="proj-sem-name"
                        className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                      >
                        Semester Label (Optional)
                      </label>
                      <input
                        id="proj-sem-name"
                        type="text"
                        value={projectorSemName}
                        onChange={(e) => setProjectorSemName(e.target.value)}
                        placeholder="e.g., Year 3 - Semester 1"
                        className="w-full sm:max-w-md px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                      />
                    </div>

                    {/* Desktop Table Header */}
                    <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                      <div className="col-span-3">Course Code</div>
                      <div className="col-span-4">Course Title</div>
                      <div className="col-span-2">Credits</div>
                      <div className="col-span-2">Mark (0–100)</div>
                      <div className="col-span-1 text-right">Del</div>
                    </div>

                    <div className="space-y-3">
                      {projectorCourses.map((row, idx) => {
                        const val = validateCourse(row);
                        const weighted = val.isValid
                          ? (val.creditNum * val.markNum).toFixed(2)
                          : '—';

                        return (
                          <div
                            key={row.id}
                            className="p-3.5 sm:p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/90 space-y-2.5 sm:space-y-0"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-3 items-center">
                              <div className="sm:col-span-3">
                                <label className="sm:hidden text-xs font-bold text-slate-500 block mb-1">
                                  Course #{idx + 1} Code
                                </label>
                                <input
                                  type="text"
                                  value={row.code}
                                  onChange={(e) =>
                                    handleUpdateProjectorRow(row.id, 'code', e.target.value)
                                  }
                                  placeholder="CSM 351"
                                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm font-semibold uppercase text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                                />
                              </div>

                              <div className="sm:col-span-4">
                                <label className="sm:hidden text-xs font-bold text-slate-500 block mb-1">
                                  Course Name
                                </label>
                                <input
                                  type="text"
                                  value={row.name}
                                  onChange={(e) =>
                                    handleUpdateProjectorRow(row.id, 'name', e.target.value)
                                  }
                                  placeholder="Operating Systems"
                                  className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                                />
                              </div>

                              <div className="grid grid-cols-2 sm:contents gap-2.5">
                                <div className="sm:col-span-2">
                                  <label className="sm:hidden text-xs font-bold text-slate-500 block mb-1">
                                    Credits
                                  </label>
                                  <input
                                    type="number"
                                    min="0.5"
                                    step="0.5"
                                    value={row.credit}
                                    onChange={(e) =>
                                      handleUpdateProjectorRow(row.id, 'credit', e.target.value)
                                    }
                                    placeholder="3"
                                    className={`w-full px-3 py-2 rounded-lg bg-white border text-sm font-bold tabular-nums focus:outline-none focus:ring-2 ${
                                      val.errors?.credit
                                        ? 'border-rose-500 focus:ring-rose-500 text-rose-700'
                                        : 'border-slate-300 focus:ring-[#082052] text-[#082052]'
                                    }`}
                                  />
                                </div>

                                <div className="sm:col-span-2">
                                  <label className="sm:hidden text-xs font-bold text-slate-500 block mb-1">
                                    Expected Mark
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.01"
                                    value={row.mark}
                                    onChange={(e) =>
                                      handleUpdateProjectorRow(row.id, 'mark', e.target.value)
                                    }
                                    placeholder="75"
                                    className={`w-full px-3 py-2 rounded-lg bg-white border text-sm font-bold tabular-nums focus:outline-none focus:ring-2 ${
                                      val.errors?.mark
                                        ? 'border-rose-500 focus:ring-rose-500 text-rose-700'
                                        : 'border-slate-300 focus:ring-[#082052] text-[#082052]'
                                    }`}
                                  />
                                </div>
                              </div>

                              <div className="sm:col-span-1 flex items-center justify-between sm:justify-end">
                                <span className="sm:hidden text-xs font-semibold text-slate-500 tabular-nums">
                                  Weighted: {weighted}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveProjectorRow(row.id)}
                                  aria-label="Remove projected course"
                                  className="p-2 rounded-lg hover:bg-rose-50 text-slate-400"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1 text-xs">
                              <div className="flex items-center gap-3">
                                {val.errors?.credit && (
                                  <span className="text-rose-600 font-semibold flex items-center gap-1">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    {val.errors.credit}
                                  </span>
                                )}
                                {val.errors?.mark && (
                                  <span className="text-rose-600 font-semibold flex items-center gap-1">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    {val.errors.mark}
                                  </span>
                                )}
                              </div>
                              <span className="hidden sm:inline text-slate-500 tabular-nums ml-auto">
                                Weighted Points:{' '}
                                <strong className="text-slate-800">{weighted}</strong>
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={handleAddProjectorRow}
                        className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#082052] font-bold text-sm flex items-center gap-2 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        Add Another Course
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setProjectorCourses([
                            { id: `proj-${Date.now()}-1`, code: '', name: '', credit: '3', mark: '' },
                            { id: `proj-${Date.now()}-2`, code: '', name: '', credit: '3', mark: '' },
                            { id: `proj-${Date.now()}-3`, code: '', name: '', credit: '3', mark: '' }
                          ])
                        }
                        className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-sm flex items-center gap-2 transition-colors"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Clear Courses
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Column: Live Projected Cumulative CWA Result Card */}
                <div className="bg-[#082052] text-white rounded-2xl p-6 shadow-xl sticky top-20 space-y-5">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#F8F0E5]">
                      Projected Outcome
                    </span>
                    <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white mt-0.5">New Cumulative CWA</h2>
                  </div>

                  {!projectionResult.isValid ? (
                    <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 text-sm text-slate-300 leading-relaxed">
                      Enter your <strong>Current Cumulative CWA</strong> and{' '}
                      <strong>Completed Credit Hours</strong> on the left to see how this semester changes your overall CWA.
                    </div>
                  ) : (
                    <>
                      {/* Main Projected CWA Display */}
                      <div className="p-5 rounded-2xl bg-gradient-to-br from-[#082052] to-slate-900 border border-[#F8F0E5]/30 text-center">
                        <span className="text-xs uppercase tracking-wider text-[#F8F0E5] font-semibold">
                          Projected Cumulative CWA
                        </span>
                        <div className="mt-1 flex items-baseline gap-2">
                          <span
                            className={`text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums ${
                              targetResult.requiredAverage > 100
                                ? 'text-rose-400'
                                : 'text-[#F8F0E5]'
                            }`}
                          >
                            {formatCWA(projectionResult.projectedCumulativeCwa)}
                          </span>
                          <span className="text-sm text-slate-400">/ 100.00</span>
                        </div>

                        {/* Net Delta Pill */}
                        <div className="mt-3 flex items-center justify-center">
                          {projectionResult.delta > 0.005 ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 tabular-nums">
                              <ArrowUpRight className="w-4 h-4" />+
                              {projectionResult.delta.toFixed(2)} from{' '}
                              {projectionResult.priorCwa.toFixed(2)}
                            </span>
                          ) : projectionResult.delta < -0.005 ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/30 tabular-nums">
                              <ArrowDownRight className="w-4 h-4" />
                              {projectionResult.delta.toFixed(2)} from{' '}
                              {projectionResult.priorCwa.toFixed(2)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-slate-800 text-slate-300 tabular-nums">
                              No change ({projectionResult.priorCwa.toFixed(2)})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Detailed Breakdown */}
                      <div className="space-y-2.5 text-xs sm:text-sm">
                        <div className="flex items-center justify-between py-2 border-b border-slate-800">
                          <span className="text-slate-400">This New Semester CWA</span>
                          <span className="font-extrabold text-sky-300 tabular-nums">
                            {projectionResult.semMetrics.cwa !== null
                              ? formatCWA(projectionResult.semMetrics.cwa)
                              : '0.00'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-2 border-b border-slate-800">
                          <span className="text-slate-400">New Semester Credits</span>
                          <span className="font-bold tabular-nums">
                            +{projectionResult.semMetrics.totalCredits} cr
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-2 border-b border-slate-800">
                          <span className="text-slate-400">Total Combined Credits</span>
                          <span className="font-bold tabular-nums">
                            {projectionResult.totalCombinedCredits} cr
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-2 border-b border-slate-800">
                          <span className="text-slate-400">Total Combined Points</span>
                          <span className="font-bold tabular-nums">
                            {projectionResult.combinedWeightedMarks.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleSaveProjectedSemesterToRecords}
                        className="w-full py-3.5 px-5 rounded-xl bg-[#F8F0E5] hover:brightness-95 text-[#082052] font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-colors"
                      >
                        <Save className="w-4.5 h-4.5" />
                        Save New Semester to Transcript
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 3: CUMULATIVE CWA CALCULATOR & TRANSCRIPT MANAGER
             ================================================================ */}
          {activeTab === 'cumulative' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-slate-900">
                    Cumulative CWA &amp; Academic Transcript
                  </h1>
                  <p className="text-sm text-slate-600">
                    Manage all saved semesters. Cumulative CWA is weighted across every single credit hour taken.
                  </p>
                </div>
                <button
                  onClick={() => {
                    handleClearDraftForm();
                    setActiveTab('calculator');
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#082052] hover:brightness-110 text-white font-bold text-sm flex items-center gap-2 self-start"
                >
                  <Plus className="w-4 h-4" />
                  Add New Semester
                </button>
              </div>

              {/* Overall Cumulative Banner + Credit-Weighting Comparison */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-gradient-to-br from-[#082052] to-[#082052] text-white rounded-2xl p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#F8F0E5]">
                      Official Credit-Weighted Cumulative CWA
                    </span>
                    <div className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
                      {cumulativeMetrics.cumulativeCwa !== null
                        ? formatCWA(cumulativeMetrics.cumulativeCwa)
                        : '0.00'}
                    </div>
                    <p className="mt-2 text-xs text-[#F8F0E5] tabular-nums">
                      Σ Weighted Marks ({cumulativeMetrics.cumulativeWeightedMarks.toFixed(2)}) ÷ Σ
                      Credit Hours ({cumulativeMetrics.cumulativeCredits})
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 shrink-0">
                    <div className="p-3.5 rounded-xl bg-white/10 border border-white/15">
                      <span className="text-xs uppercase text-slate-400 font-semibold block">
                        Semesters
                      </span>
                      <span className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-200">
                        {cumulativeMetrics.completedSemestersCount}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-white/10 border border-white/15">
                      <span className="text-xs uppercase text-slate-400 font-semibold block">
                        Total Credits
                      </span>
                      <span className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-200">
                        {cumulativeMetrics.cumulativeCredits}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Educational Comparison Card: Weighted vs Simple Average */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                      <Info className="w-4 h-4 text-[#0284C7]" />
                      Why Credit Weighting Matters
                    </div>
                    <div className="mt-3 flex items-baseline justify-between">
                      <div>
                        <span className="text-xs text-slate-500 block">Credit-Weighted Average</span>
                        <span className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-[#082052]">
                          {formatCWA(cumulativeMetrics.cumulativeCwa)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-slate-500 block">Unweighted Sem Avg</span>
                        <span className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-slate-400 line-through">
                          {formatCWA(cumulativeMetrics.unweightedAverageOfSemesters)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-slate-600 leading-relaxed">
                    Semesters with higher credit loads carry greater mathematical weight toward your final CWA.
                  </p>
                </div>
              </div>

              {/* Semesters List (Expandable Accordions) */}
              {cumulativeMetrics.semesterBreakdown.length === 0 ? (
                <div className="bg-white rounded-2xl p-12 border border-slate-200 text-center">
                  <Layers className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">No Saved Semesters</h2>
                  <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                    Use the Semester Calculator to compute and save your first semester, or load a sample transcript to explore.
                  </p>
                  <div className="mt-5 flex items-center justify-center gap-3">
                    <button
                      onClick={() => setActiveTab('calculator')}
                      className="px-5 py-2.5 rounded-xl bg-[#082052] text-white text-sm font-bold"
                    >
                      Go to Calculator
                    </button>
                    <button
                      onClick={handleLoadSampleTranscript}
                      className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold"
                    >
                      Load Sample Data
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {cumulativeMetrics.semesterBreakdown.map((sem) => {
                    const isExpanded = !!expandedSemesterIds[sem.id];
                    return (
                      <div
                        key={sem.id}
                        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
                      >
                        {/* Accordion Header */}
                        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 bg-white">
                          <button
                            type="button"
                            onClick={() => toggleSemesterAccordion(sem.id)}
                            className="flex items-center gap-3 text-left flex-1 min-w-[200px]"
                          >
                            <div className="p-2 rounded-xl bg-slate-100 text-slate-700">
                              {isExpanded ? (
                                <ChevronUp className="w-5 h-5" />
                              ) : (
                                <ChevronDown className="w-5 h-5" />
                              )}
                            </div>
                            <div>
                              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                                {sem.name}
                              </h3>
                              <p className="text-xs text-slate-500 tabular-nums">
                                {sem.metrics.validCourseCount} Courses • {sem.metrics.totalCredits}{' '}
                                Credits • Weighted Pts: {sem.metrics.totalWeightedMarks.toFixed(2)}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-4 sm:gap-6">
                            <div className="text-right">
                              <span className="text-xs uppercase font-bold text-slate-400 block">
                                Semester CWA
                              </span>
                              <span className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-[#082052]">
                                {formatCWA(sem.metrics.cwa)}
                              </span>
                            </div>

                            <div className="text-right hidden sm:block">
                              <span className="text-xs uppercase font-bold text-slate-400 block">
                                Running Cum.
                              </span>
                              <span className="text-base font-bold text-slate-700 tabular-nums">
                                {formatCWA(sem.runningCumulativeCwa)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleLoadSemesterIntoCalculator(sem)}
                                title="Open in Calculator"
                                className="p-2 rounded-lg text-slate-500 hover:text-[#082052] hover:bg-[#F8F0E5] transition-colors"
                              >
                                <Edit3 className="w-4.5 h-4.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSemester(sem)}
                                title="Delete Semester"
                                className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              >
                                <Trash2 className="w-4.5 h-4.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Expanded Course Editor */}
                        {isExpanded && (
                          <div className="border-t border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-3">
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse min-w-[540px]">
                                <thead>
                                  <tr className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                                    <th className="pb-2 pr-3">Code</th>
                                    <th className="pb-2 pr-3">Course Name</th>
                                    <th className="pb-2 pr-3 w-24">Credits</th>
                                    <th className="pb-2 pr-3 w-28">Mark (0–100)</th>
                                    <th className="pb-2 pr-3 text-right">Weighted</th>
                                    <th className="pb-2 text-right w-12">Action</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200/70 text-sm">
                                  {sem.courses.map((course) => {
                                    const val = validateCourse(course);
                                    return (
                                      <tr key={course.id}>
                                        <td className="py-2 pr-3">
                                          <input
                                            type="text"
                                            value={course.code}
                                            onChange={(e) =>
                                              handleInlineCourseUpdate(
                                                sem.id,
                                                course.id,
                                                'code',
                                                e.target.value
                                              )
                                            }
                                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-semibold uppercase text-xs"
                                          />
                                        </td>
                                        <td className="py-2 pr-3">
                                          <input
                                            type="text"
                                            value={course.name}
                                            onChange={(e) =>
                                              handleInlineCourseUpdate(
                                                sem.id,
                                                course.id,
                                                'name',
                                                e.target.value
                                              )
                                            }
                                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs"
                                          />
                                        </td>
                                        <td className="py-2 pr-3">
                                          <input
                                            type="number"
                                            min="0.5"
                                            step="0.5"
                                            value={course.credit}
                                            onChange={(e) =>
                                              handleInlineCourseUpdate(
                                                sem.id,
                                                course.id,
                                                'credit',
                                                e.target.value
                                              )
                                            }
                                            className={`w-full px-2.5 py-1.5 rounded-lg bg-white border text-xs font-bold tabular-nums ${
                                              val.errors?.credit
                                                ? 'border-rose-500 text-rose-700'
                                                : 'border-slate-300'
                                            }`}
                                          />
                                        </td>
                                        <td className="py-2 pr-3">
                                          <input
                                            type="number"
                                            min="0"
                                            max="100"
                                            step="0.01"
                                            value={course.mark}
                                            onChange={(e) =>
                                              handleInlineCourseUpdate(
                                                sem.id,
                                                course.id,
                                                'mark',
                                                e.target.value
                                              )
                                            }
                                            className={`w-full px-2.5 py-1.5 rounded-lg bg-white border text-xs font-bold tabular-nums ${
                                              val.errors?.mark
                                                ? 'border-rose-500 text-rose-700'
                                                : 'border-slate-300'
                                            }`}
                                          />
                                        </td>
                                        <td className="py-2 pr-3 text-right font-bold tabular-nums text-slate-700">
                                          {val.isValid
                                            ? (val.creditNum * val.markNum).toFixed(2)
                                            : 'Invalid'}
                                        </td>
                                        <td className="py-2 text-right">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleInlineDeleteCourse(sem.id, course.id)
                                            }
                                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                          >
                                            <Trash2 className="w-4 h-4" />
                                          </button>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>

                            <div className="pt-2 flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() => handleInlineAddCourse(sem.id)}
                                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-800 flex items-center gap-1.5"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Add Course to {sem.name}
                              </button>
                              <span className="text-xs text-slate-500">
                                Changes save automatically
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================================================================
              TAB 4: ACADEMIC PERFORMANCE TRACKER
             ================================================================ */}
          {activeTab === 'tracker' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-slate-900">
                  Academic Performance Tracker
                </h1>
                <p className="text-sm text-slate-600">
                  Visualize semester-by-semester CWA trajectories, credit accumulation, and net term changes.
                </p>
              </div>

              {chartData.length === 0 ? (
                <div className="bg-white rounded-2xl p-12 border border-slate-200 text-center">
                  <TrendingUp className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">No Academic History to Plot</h2>
                  <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                    Record your semesters in the Calculator or load a sample academic transcript to view interactive performance charts.
                  </p>
                  <div className="mt-5 flex items-center justify-center gap-3">
                    <button
                      onClick={() => setActiveTab('calculator')}
                      className="px-5 py-2.5 rounded-xl bg-[#082052] text-white text-sm font-bold"
                    >
                      Enter Semester Marks
                    </button>
                    <button
                      onClick={handleLoadSampleTranscript}
                      className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold"
                    >
                      Load Sample Transcript
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Main Interactive Chart */}
                  <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
                      <div>
                        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                          Semester CWA vs. Cumulative CWA Trajectory
                        </h2>
                        <p className="text-xs text-slate-500">
                          Hover or tap points to inspect exact semester and cumulative averages
                        </p>
                      </div>
                      <div className="flex items-center gap-4 text-xs font-semibold">
                        <span className="flex items-center gap-1.5 text-[#0284C7]">
                          <span className="w-3 h-3 rounded-full bg-[#0284C7]" />
                          Semester CWA
                        </span>
                        <span className="flex items-center gap-1.5 text-[#082052]">
                          <span className="w-3 h-3 rounded-full bg-[#082052]" />
                          Cumulative CWA
                        </span>
                      </div>
                    </div>

                    <div className="h-80 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart
                          data={chartData}
                          margin={{ top: 15, right: 20, left: -10, bottom: 5 }}
                        >
                          <defs>
                            <linearGradient id="cumFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#082052" stopOpacity={0.18} />
                              <stop offset="95%" stopColor="#082052" stopOpacity={0.0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis
                            dataKey="name"
                            tick={{ fontSize: 12, fill: '#475569' }}
                            tickMargin={8}
                          />
                          <YAxis
                            domain={[0, 100]}
                            tick={{ fontSize: 12, fill: '#475569' }}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#082052',
                              color: '#F8F0E5',
                              borderRadius: '12px',
                              border: 'none',
                              fontSize: '12px'
                            }}
                            itemStyle={{ color: '#F8F0E5' }}
                          />
                          <Area
                            type="monotone"
                            dataKey="cumulativeCwa"
                            fill="url(#cumFill)"
                            stroke="none"
                          />
                          <Line
                            type="monotone"
                            dataKey="semesterCwa"
                            name="Semester CWA"
                            stroke="#0284C7"
                            strokeWidth={2.5}
                            dot={{ r: 4 }}
                            activeDot={{ r: 6 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="cumulativeCwa"
                            name="Cumulative CWA"
                            stroke="#082052"
                            strokeWidth={3.5}
                            dot={{ r: 6, fill: '#F8F0E5', stroke: '#082052', strokeWidth: 2 }}
                            activeDot={{ r: 8 }}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Semester-by-Semester Breakdown Table */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                    <div className="p-5 border-b border-slate-200">
                      <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                        Semester-by-Semester Progression Breakdown
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse min-w-[680px]">
                        <thead>
                          <tr className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                            <th className="py-3.5 px-4">Semester</th>
                            <th className="py-3.5 px-4 text-right">Courses</th>
                            <th className="py-3.5 px-4 text-right">Credits</th>
                            <th className="py-3.5 px-4 text-right">Weighted Pts</th>
                            <th className="py-3.5 px-4 text-right">Semester CWA</th>
                            <th className="py-3.5 px-4 text-right">Change vs Prev</th>
                            <th className="py-3.5 px-4 text-right">Cumulative CWA</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {cumulativeMetrics.semesterBreakdown.map((sem) => (
                            <tr key={sem.id} className="hover:bg-slate-50/80">
                              <td className="py-3.5 px-4 font-bold text-[#082052]">{sem.name}</td>
                              <td className="py-3.5 px-4 text-right tabular-nums text-slate-600">
                                {sem.metrics.validCourseCount}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums text-slate-600">
                                {sem.metrics.totalCredits}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums text-slate-600">
                                {sem.metrics.totalWeightedMarks.toFixed(2)}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums font-extrabold text-[#0284C7]">
                                {formatCWA(sem.metrics.cwa)}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                {sem.deltaFromPrevious === null ? (
                                  <span className="text-slate-400 text-xs">—</span>
                                ) : sem.deltaFromPrevious > 0.005 ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                                    <ArrowUpRight className="w-4.5 h-4.5" />+
                                    {sem.deltaFromPrevious.toFixed(2)}
                                  </span>
                                ) : sem.deltaFromPrevious < -0.005 ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                                    <ArrowDownRight className="w-4.5 h-4.5" />
                                    {sem.deltaFromPrevious.toFixed(2)}
                                  </span>
                                ) : (
                                  <span className="text-slate-500 text-xs font-semibold">0.00</span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums font-extrabold text-[#082052]">
                                                               {formatCWA(sem.runningCumulativeCwa)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================================================================
              TAB 5: CWA TARGET CALCULATOR
             ================================================================ */}
          {activeTab === 'target' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-slate-900">CWA Target Calculator</h1>
                <p className="text-sm text-slate-600">
                  Determine the exact weighted average mark needed in your upcoming semester to achieve your target Cumulative CWA.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Input Form */}
                <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">Academic Parameters</h2>
                    {cumulativeMetrics.cumulativeCwa !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setTargetManuallyEdited(false);
                          setTargetInputs((prev) => ({
                            ...prev,
                            currentCwa: cumulativeMetrics.cumulativeCwa.toFixed(2),
                            completedCredits: String(cumulativeMetrics.cumulativeCredits)
                          }));
                          showToast('Synced with your saved transcript.', 'info');
                        }}
                        className="text-xs font-bold text-[#082052] hover:underline"
                      >
                        Sync Saved Record
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Current Cumulative CWA (0–100)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={targetInputs.currentCwa}
                      onChange={(e) => {
                        setTargetManuallyEdited(true);
                        setTargetInputs((p) => ({ ...p, currentCwa: e.target.value }));
                      }}
                      placeholder="e.g., 65.50"
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-base font-bold tabular-nums text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Completed Credit Hours
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={targetInputs.completedCredits}
                      onChange={(e) => {
                        setTargetManuallyEdited(true);
                        setTargetInputs((p) => ({ ...p, completedCredits: e.target.value }));
                      }}
                      placeholder="e.g., 45"
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-base font-bold tabular-nums text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Expected Credit Hours Next Semester
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={targetInputs.upcomingCredits}
                      onChange={(e) =>
                        setTargetInputs((p) => ({ ...p, upcomingCredits: e.target.value }))
                      }
                      placeholder="e.g., 18"
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-base font-bold tabular-nums text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Desired Target Cumulative CWA (0–100)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={targetInputs.targetCwa}
                      onChange={(e) =>
                        setTargetInputs((p) => ({ ...p, targetCwa: e.target.value }))
                      }
                      placeholder="e.g., 70.00"
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-base font-bold tabular-nums text-[#082052] focus:outline-none focus:ring-2 focus:ring-[#082052]"
                    />
                  </div>
                </div>

                {/* Target Output Card */}
                <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5">
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">Projection Analysis</h2>

                  {!targetResult.isValid ? (
                    <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-600">
                      Enter your current CWA, completed credits, upcoming semester credits, and desired target CWA to compute your required semester average.
                    </div>
                  ) : (
                    <>
                      {/* Status Badge */}
                      <div>
                        {targetResult.status === 'achievable' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-4 h-4" />
                            Mathematically Achievable
                          </span>
                        )}
                        {targetResult.status === 'challenging' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                            <AlertTriangle className="w-4 h-4" />
                            Challenging (85.00 – 100.00 Required)
                          </span>
                        )}
                        {targetResult.status === 'unachievable' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
                            <XCircle className="w-4 h-4" />
                            Mathematically Unachievable (&gt;100.00)
                          </span>
                        )}
                        {targetResult.status === 'already_met' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-100 text-sky-800">
                            <Sparkles className="w-4 h-4" />
                            Target Already Secured
                          </span>
                        )}
                      </div>

                      {/* Main Metric Box */}
                      <div className="p-6 rounded-2xl bg-[#082052] text-white">
                        <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                          Required Next Semester Average
                        </span>
                        <div className="mt-1 flex items-baseline gap-2">
                          <span
                            className={`text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums ${
                              targetResult.requiredAverage > 100
                                ? 'text-rose-400'
                                : 'text-[#F8F0E5]'
                            }`}
                          >
                            {targetResult.requiredAverage.toFixed(2)}
                          </span>
                          <span className="text-sm text-slate-400">/ 100.00</span>
                        </div>

                        {/* Progress Bar */}
                        <div className="mt-4">
                          <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                targetResult.requiredAverage > 100
                                  ? 'bg-rose-500'
                                  : targetResult.requiredAverage >= 85
                                  ? 'bg-[#F8F0E5]'
                                  : 'bg-emerald-400'
                              }`}
                              style={{
                                width: `${Math.max(
                                  0,
                                  Math.min(100, targetResult.requiredAverage)
                                )}%`
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Explanation */}
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 leading-relaxed space-y-2">
                        {targetResult.status === 'unachievable' ? (
                          <p>
                            To raise a <strong>{Number(targetInputs.currentCwa).toFixed(2)}</strong>{' '}
                            CWA across <strong>{targetInputs.completedCredits}</strong> credits up to{' '}
                            <strong>{Number(targetInputs.targetCwa).toFixed(2)}</strong> within{' '}
                            <strong>{targetInputs.upcomingCredits}</strong> upcoming credits requires
                            an average of <strong>{targetResult.requiredAverage.toFixed(2)}</strong>,
                            which exceeds the maximum possible mark of 100.00. Consider spreading this
                            goal across two or more semesters.
                          </p>
                        ) : targetResult.status === 'already_met' ? (
                          <p>
                            Your current cumulative points already surpass the total points needed
                            for a <strong>{Number(targetInputs.targetCwa).toFixed(2)}</strong> CWA
                            even with minimal marks next semester.
                          </p>
                        ) : (
                          <p>
                            Across <strong>{targetInputs.upcomingCredits}</strong> upcoming credit
                            hours, you need to earn{' '}
                            <strong>{targetResult.requiredUpcomingPoints.toFixed(2)}</strong>{' '}
                            weighted points (an average mark of{' '}
                            <strong>{targetResult.requiredAverage.toFixed(2)}</strong> per credit)
                            to reach a Cumulative CWA of{' '}
                            <strong>{Number(targetInputs.targetCwa).toFixed(2)}</strong> across{' '}
                            <strong>{targetResult.totalFutureCredits}</strong> total credits.
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 6: WHAT-IF ANALYSIS SANDBOX
             ================================================================ */}
          {activeTab === 'whatif' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-slate-900">
                    What-If Grade Simulator
                  </h1>
                  <p className="text-sm text-slate-600">
                    Experiment freely with course marks. Your official records remain untouched unless you explicitly save changes.
                  </p>
                </div>
              </div>

              {sandboxSemesters.length === 0 ? (
                <div className="bg-white rounded-2xl p-12 border border-slate-200 text-center">
                  <Sliders className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">No Courses Available to Simulate</h2>
                  <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                    Save at least one semester first—or load the sample transcript—to run non-destructive What-If scenarios.
                  </p>
                  <div className="mt-5 flex items-center justify-center gap-3">
                    <button
                      onClick={() => setActiveTab('calculator')}
                      className="px-5 py-2.5 rounded-xl bg-[#082052] text-white text-sm font-bold"
                    >
                      Add Semester Courses
                    </button>
                    <button
                      onClick={handleLoadSampleTranscript}
                      className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold"
                    >
                      Load Sample Transcript
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Sticky Comparison Bar */}
                  <div className="sticky top-16 md:top-4 z-20 rounded-2xl bg-[#082052] text-white p-4 sm:p-5 shadow-xl border border-slate-700">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="grid grid-cols-3 gap-4 sm:gap-8">
                        <div>
                          <span className="text-xs uppercase text-slate-400 font-semibold block">
                            Official Saved CWA
                          </span>
                          <span className="text-xl sm:text-2xl font-bold tabular-nums text-slate-200">
                            {formatCWA(cumulativeMetrics.cumulativeCwa)}
                          </span>
                        </div>

                        <div>
                          <span className="text-xs uppercase text-[#F8F0E5] font-semibold block">
                            Simulated CWA
                          </span>
                          <span className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-white">
                            {formatCWA(sandboxMetrics.cumulativeCwa)}
                          </span>
                        </div>

                        <div>
                          <span className="text-xs uppercase text-slate-400 font-semibold block">
                            Net Change
                          </span>
                          {(() => {
                            const diff =
                              (sandboxMetrics.cumulativeCwa || 0) -
                              (cumulativeMetrics.cumulativeCwa || 0);
                            return (
                              <span
                                className={`text-xl sm:text-2xl font-bold tracking-tight tabular-nums ${
                                  diff > 0
                                    ? 'text-emerald-400'
                                    : diff < 0
                                    ? 'text-rose-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {diff >= 0 ? '+' : ''}
                                {diff.toFixed(2)}
                              </span>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSandboxBoostAll(5)}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-sky-300 transition-colors"
                        >
                          +5 Marks All
                        </button>
                        <button
                          type="button"
                          onClick={handleSandboxBoostLowest}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-[#F8F0E5] transition-colors"
                        >
                          +10 Lowest 3
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSandboxSemesters(JSON.parse(JSON.stringify(semesters)))
                          }
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 transition-colors"
                        >
                          Reset Sandbox
                        </button>
                        <button
                          type="button"
                          onClick={handleCommitSandboxToRecords}
                          className="px-3.5 py-2 rounded-xl bg-[#F8F0E5] hover:brightness-95 text-[#082052] text-xs font-extrabold transition-colors"
                        >
                          Save to Official
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Interactive Course Sliders by Semester */}
                  <div className="space-y-5">
                    {sandboxSemesters.map((sem) => {
                      const simSemMetrics = calculateSemesterMetrics(sem.courses);
                      return (
                        <div
                          key={sem.id}
                          className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4"
                        >
                          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                            <div>
                              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">{sem.name}</h3>
                              <p className="text-xs text-slate-500 tabular-nums">
                                {simSemMetrics.totalCredits} Credit Hours
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="text-xs uppercase font-bold text-slate-400 block">
                                Simulated Sem CWA
                              </span>
                              <span className="text-lg font-extrabold text-[#082052] tabular-nums">
                                {formatCWA(simSemMetrics.cwa)}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {sem.courses.map((course) => {
                              const origSem = semesters.find((s) => s.id === sem.id);
                              const origCourse = origSem?.courses.find((c) => c.id === course.id);
                              const origMark = origCourse ? Number(origCourse.mark) : Number(course.mark);
                              const curMark = Number(course.mark) || 0;
                              const markDelta = curMark - origMark;

                              return (
                                <div
                                  key={course.id}
                                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <span className="text-xs font-bold text-[#082052] mr-2">
                                        {course.code}
                                      </span>
                                      <span className="text-xs font-medium text-slate-700 truncate">
                                        {course.name}
                                      </span>
                                    </div>
                                    <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 shrink-0 tabular-nums">
                                      {course.credit} Cr
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-3">
                                    <input
                                      type="range"
                                      min="0"
                                      max="100"
                                      step="1"
                                      value={curMark}
                                      onChange={(e) =>
                                        handleSandboxMarkChange(
                                          sem.id,
                                          course.id,
                                          Number(e.target.value)
                                        )
                                      }
                                      className="flex-1 accent-[#082052] cursor-pointer"
                                    />
                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      step="0.5"
                                      value={course.mark}
                                      onChange={(e) =>
                                        handleSandboxMarkChange(sem.id, course.id, e.target.value)
                                      }
                                      className="w-18 px-2 py-1 rounded-lg bg-white border border-slate-300 text-sm font-extrabold text-right tabular-nums"
                                    />
                                  </div>

                                  <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                                    <span>Original: {origMark.toFixed(1)}</span>
                                    {Math.abs(markDelta) > 0.01 && (
                                      <span
                                        className={`font-bold ${
                                          markDelta > 0 ? 'text-emerald-600' : 'text-rose-600'
                                        }`}
                                      >
                                        {markDelta > 0 ? `+${markDelta.toFixed(1)}` : markDelta.toFixed(1)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================================================================
              TAB 7: SETTINGS, CLASSIFICATION, EXPORT & VERIFICATION SUITE
             ================================================================ */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-slate-900">
                  Settings, Export &amp; Engine Verification
                </h1>
                <p className="text-sm text-slate-600">
                  Export transcripts, configure optional classification thresholds, manage device storage, and verify calculation accuracy.
                </p>
              </div>

              {/* 1. Data Export & Backup Management */}
              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                  Academic Records &amp; Reporting
                </h2>
                <p className="text-xs text-slate-600">
                  Your records are stored locally in your browser (<code className="font-mono bg-slate-100 px-1 py-0.5 rounded">localStorage</code>) so they work offline without requiring an account.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleExportCSV}
                    className="p-3.5 rounded-xl bg-[#082052] hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Export CSV Transcript
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="p-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Printer className="w-4 h-4" />
                    Print / Save PDF Report
                  </button>

                  <button
                    type="button"
                    onClick={handleExportJSON}
                    className="p-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#082052] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Export JSON Backup
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="p-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#082052] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    Import JSON Backup
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportJSON}
                    className="hidden"
                  />
                </div>
                <p className="text-xs text-slate-500">
                  Choose “Save as PDF” in the browser print dialog to download this formatted report.
                </p>

                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleLoadSampleTranscript}
                    className="px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition-colors"
                  >
                    Load Sample Transcript
                  </button>

                  <button
                    type="button"
                    onClick={handleResetAllData}
                    className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Reset All Data
                  </button>
                </div>
              </div>

              {/* 2. Configurable Optional Degree Classification Boundaries */}
              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                      Custom Classification Thresholds (Optional)
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      CWA calculation is strictly distinct from degree classification. Official degree classifications follow your institution's academic regulations and may vary by programme.
                    </p>
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={showClassificationOnDashboard}
                      onChange={(e) => setShowClassificationOnDashboard(e.target.checked)}
                      className="w-4 h-4 rounded accent-[#082052]"
                    />
                    <span className="text-xs font-bold text-slate-700">
                      Show Badge on Dashboard
                    </span>
                  </label>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950 leading-relaxed">
                  <strong>Policy Notice:</strong> To ensure zero unverified university rules are assumed, no hardcoded degree boundaries are pre-filled. You may enter your faculty’s official CWA thresholds below if you wish to display a reference label.
                </div>

                <div className="space-y-2.5">
                  {classificationBounds.map((bound, idx) => (
                    <div key={idx} className="flex items-center gap-2 sm:gap-3 min-w-0">
                      <input
                        type="text"
                        value={bound.label}
                        onChange={(e) =>
                          setClassificationBounds((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, label: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Classification Label (e.g., First Class)"
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      />
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={bound.min}
                        onChange={(e) =>
                          setClassificationBounds((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, min: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Min CWA"
                        className="w-24 sm:w-28 shrink-0 px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setClassificationBounds((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="shrink-0 p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setClassificationBounds((prev) => [...prev, { label: '', min: '' }])
                    }
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Custom Boundary
                  </button>
                </div>
              </div>

              {/* 3. Automated Calculation Engine Verification Suite */}
              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-emerald-600" />
                      <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                        Mathematical Engine Verification Suite (14 Automated Tests)
                      </h2>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Independently verifies single-course, multi-course, mixed credits, zero-mark handling, decimal precision, validation guards, multi-semester weighting, Target CWA, What-If simulations, and Next-Semester Projections.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const res = runEngineVerificationTests();
                      setTestResults(res);
                      const passed = res.filter((r) => r.pass).length;
                      showToast(
                        `Verification complete: ${passed}/${res.length} tests passed.`,
                        passed === res.length ? 'success' : 'error'
                      );
                    }}
                    className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-2 shrink-0 self-start"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Run Verification Tests
                  </button>
                </div>

                {testResults && (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs min-w-[540px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-bold">
                          <th className="py-2.5 px-3">#</th>
                          <th className="py-2.5 px-3">Test Case</th>
                          <th className="py-2.5 px-3">Expected</th>
                          <th className="py-2.5 px-3">Actual</th>
                          <th className="py-2.5 px-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {testResults.map((t) => (
                          <tr key={t.id}>
                            <td className="py-2.5 px-3 font-mono text-slate-500">{t.id}</td>
                            <td className="py-2.5 px-3 font-semibold text-[#082052]">{t.name}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-600">{t.expected}</td>
                            <td className="py-2.5 px-3 font-mono font-bold text-[#082052]">
                              {t.actual}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {t.pass ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                                  <Check className="w-3 h-3" />
                                  PASS
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                                  <X className="w-3 h-3" />
                                  FAIL
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Toast & Confirmation Dialog */}
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <ConfirmModal
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmLabel={confirmDialog.confirmLabel}
        danger={confirmDialog.danger}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}