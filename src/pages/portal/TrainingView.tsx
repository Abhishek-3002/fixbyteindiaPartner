import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface TrainingCourse {
  id: string;
  code: string;
  title: string;
  category: string;
  summary: string;
  durationMinutes: number;
  completed: boolean;
}

export const TrainingView: React.FC = () => {
  const { apiFetch } = useAuth();
  const [courses, setCourses] = useState<TrainingCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/staff-workspace/training');
      if (res.ok) {
        const d = await res.json();
        setCourses(d.courses ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const markComplete = async (courseId: string, title: string) => {
    const res = await apiFetch(`/api/staff-workspace/training/${courseId}/complete`, { method: 'POST' });
    if (res.ok) {
      setMsg(`Completed "${title}".`);
      await load();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Staff Training Center</h1>
        <p className="text-xs text-slate-500 mt-1">
          Mandatory onboarding, pricing compliance, and CRM standards for FIXBYTE INDIA team members.
        </p>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          {msg}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading training modules...</p>
      ) : courses.length === 0 ? (
        <p className="text-sm text-slate-500 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
          No active training modules assigned yet.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {courses.map((c) => (
            <div
              key={c.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400">
                    <BookOpen className="w-3.5 h-3.5" /> {c.category}
                  </span>
                  <span className="tabular-nums">{c.durationMinutes} min</span>
                </div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{c.title}</h2>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{c.summary}</p>
              </div>
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                {c.completed ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" /> Completed
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => markComplete(c.id, c.title)}
                    className="w-full rounded-lg bg-blue-700 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    Mark Module Complete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
