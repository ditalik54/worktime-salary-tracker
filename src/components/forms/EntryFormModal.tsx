import { useMemo, useRef, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Input, Select, Textarea } from "../ui/Field";
import { DatePicker } from "../ui/DatePicker";
import { useData } from "../../context/DataContext";
import { useToast } from "../../context/ToastContext";
import {
  validateEntry,
  type EntryFormValues,
  type FieldErrors,
} from "../../lib/validation";
import type { WorkEntry } from "../../types/db";
import { toScaled } from "../../lib/money";
import { formatDate, formatHours, formatHoursH } from "../../lib/format";
import { addDays } from "../../lib/dates";
import { cn } from "../ui/cn";

interface Props {
  open: boolean;
  entry: WorkEntry | null;
  defaults?: { work_date?: string; work_object_id?: string };
  onClose(): void;
}

const QUICK_HOURS = ["4", "6", "8", "10", "12"];
/** one entry per day (the database enforces the same: work_entries_one_per_day) */
// one entry per day AND object: several objects on the same day are allowed
const ONE_PER_DAY = false;

export function EntryFormModal(props: Props) {
  if (!props.open) return null;
  // Mounting a fresh form on every open initialises its state synchronously
  return <EntryForm {...props} />;
}

function EntryForm({ open, entry: initial, defaults, onClose }: Props) {
  const { objects, entries, today, addEntry, editEntry, addObject } = useData();
  const toast = useToast();
  // the entry being edited: the one opened, or the one of a day picked in the calendar
  const [entry, setEntry] = useState<WorkEntry | null>(initial);
  const [values, setValues] = useState<EntryFormValues>(() => {
    const entry = initial;
    if (entry)
      return {
        work_date: entry.work_date,
        work_object_id: entry.work_object_id,
        hours: String(Number(entry.hours)),
        comment: entry.comment ?? "",
      };
    const lastObj = entries.find((e) =>
      objects.some((o) => o.id === e.work_object_id && o.status === "active"),
    )?.work_object_id;
    const firstActive = objects.find((o) => o.status === "active")?.id;
    return {
      work_date: defaults?.work_date ?? today,
      work_object_id: defaults?.work_object_id ?? lastObj ?? firstActive ?? "",
      hours: "",
      comment: "",
    };
  });
  const [errors, setErrors] = useState<FieldErrors<EntryFormValues>>({});
  const [saving, setSaving] = useState(false);
  const [newObject, setNewObject] = useState<string | null>(null);
  const [creatingObject, setCreatingObject] = useState(false);
  const inFlight = useRef(false);

  const available = useMemo(
    () =>
      objects.filter(
        (o) =>
          o.status === "active" ||
          o.id === entry?.work_object_id ||
          o.id === values.work_object_id,
      ),
    [objects, entry, values.work_object_id],
  );

  const objLabel = (id: string) =>
    objects.find((o) => o.id === id)?.name ?? "—";
  const sameDay = useMemo(
    () =>
      entries.filter(
        (e) => e.work_date === values.work_date && e.id !== entry?.id,
      ),
    [entries, values.work_date, entry],
  );
  const sameDayH = sameDay.reduce((a, e) => a + toScaled(e.hours), 0);
  const clash = sameDay.find(
    (e) => ONE_PER_DAY || e.work_object_id === values.work_object_id,
  );
  const clashText = clash
    ? `На ${formatDate(clash.work_date)} вже записано ${formatHours(clash.hours)} (${objLabel(clash.work_object_id)}). Відредагуйте той запис, виберіть інший об'єкт або іншу дату`
    : undefined;

  const marked = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of entries) {
      const t = `${formatHours(e.hours)} · ${objLabel(e.work_object_id)}`;
      m.set(e.work_date, m.has(e.work_date) ? `${m.get(e.work_date)}, ${t}` : t);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, objects]);
  const switched = !!entry && entry.id !== initial?.id;

  /** Picking a day that already has hours opens that day's entry for editing. */
  const pickDate = (d: string) => {
    // the same day on the same object opens that entry; another object on that day is a new entry
    const existing = entries.find(
      (e) =>
        e.work_date === d &&
        e.id !== entry?.id &&
        e.work_object_id === values.work_object_id,
    );
    if (existing && existing.id !== initial?.id) {
      setEntry(existing);
      setValues({
        work_date: existing.work_date,
        work_object_id: existing.work_object_id,
        hours: String(Number(existing.hours)),
        comment: existing.comment ?? "",
      });
      setErrors({});
      return;
    }
    if (existing && existing.id === initial?.id) {
      setEntry(initial);
      setValues({
        work_date: initial.work_date,
        work_object_id: initial.work_object_id,
        hours: String(Number(initial.hours)),
        comment: initial.comment ?? "",
      });
      setErrors({});
      return;
    }
    if (switched) {
      // left the picked day for a free one: back to adding (or to the entry that was opened)
      setEntry(initial);
      setValues((v) => ({
        ...v,
        work_date: d,
        hours: initial ? String(Number(initial.hours)) : "",
        comment: initial?.comment ?? "",
      }));
      setErrors({});
      return;
    }
    set("work_date", d);
  };

  const set = <K extends keyof EntryFormValues>(
    k: K,
    v: EntryFormValues[K],
  ) => {
    setValues((s) => ({ ...s, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const createObject = async () => {
    const name = newObject?.trim();
    if (!name) return;
    setCreatingObject(true);
    try {
      const o = await addObject({ name, address: null, description: null });
      set("work_object_id", o.id);
      setNewObject(null);
      toast.success(`Об'єкт «${o.name}» створено`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCreatingObject(false);
    }
  };

  const submit = async (e: FormEvent, keepOpen = false) => {
    e.preventDefault();
    if (inFlight.current) return; // prevent duplicate submissions
    const { errors: errs, hours } = validateEntry(values);
    if (clash) {
      setErrors({ ...errs, work_date: clashText });
      return;
    }
    setErrors(errs);
    if (hours === null) return;
    inFlight.current = true;
    setSaving(true);
    const payload = {
      work_date: values.work_date,
      work_object_id: values.work_object_id,
      hours,
      comment: values.comment.trim() || null,
    };
    try {
      if (entry) await editEntry(entry.id, payload);
      else await addEntry(payload);
      toast.success(
        entry
          ? "Запис оновлено"
          : `Збережено: ${formatHoursH(toScaled(hours))}`,
      );
      if (keepOpen && !entry)
        setValues((v) => ({
          ...v,
          work_date: addDays(v.work_date, 1),
          hours: "",
          comment: "",
        }));
      else onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      title={entry ? "Редагувати запис" : "Додати години"}
      description={
        entry ? undefined : "Запис зберігається в хмарній базі даних"
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Скасувати
          </Button>
          {!entry && (
            <Button
              variant="secondary"
              onClick={(e) => submit(e, true)}
              disabled={saving || !objects.length || !!clash}
            >
              Зберегти і додати ще
            </Button>
          )}
          <Button
            type="submit"
            form="entry-form"
            loading={saving}
            disabled={(!objects.length && !entry) || !!clash}
          >
            {entry ? "Зберегти зміни" : "Зберегти"}
          </Button>
        </>
      }
    >
      <form
        id="entry-form"
        onSubmit={(e) => submit(e)}
        className="grid gap-4"
        noValidate
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <DatePicker
              label="Дата"
              required
              value={values.work_date}
              onChange={pickDate}
              marked={marked}
              today={today}
              error={errors.work_date ?? clashText}
              hint={
                switched
                  ? "На цей день години вже записано: можна їх змінити"
                  : sameDay.length && !clash
                    ? `Цього дня вже: ${formatHoursH(sameDayH)}`
                    : undefined
              }
            />
            {clash && (
              <button
                type="button"
                className="justify-self-start text-xs text-accent hover:underline"
                onClick={() => {
                  setEntry(clash);
                  setValues({
                    work_date: clash.work_date,
                    work_object_id: clash.work_object_id,
                    hours: String(Number(clash.hours)),
                    comment: clash.comment ?? "",
                  });
                  setErrors({});
                }}
              >
                Змінити години цього дня
              </button>
            )}
          </div>
          <Input
            label="Години"
            inputMode="decimal"
            required
            placeholder="8 або 7.5"
            value={values.hours}
            onChange={(e) => set("hours", e.target.value)}
            error={errors.hours}
            suffix="год"
            data-autofocus
            autoComplete="off"
          />
        </div>
        <div
          className="-mt-1 flex flex-wrap gap-1.5"
          aria-label="Швидкий вибір годин"
        >
          {QUICK_HOURS.map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => set("hours", h)}
              className={cn(
                "h-8 rounded-lg border px-3 text-[13px] font-medium transition-colors",
                values.hours === h
                  ? "border-accent bg-accent-soft text-fg"
                  : "border-line bg-surface-2 text-muted hover:text-fg",
              )}
            >
              {h} год
            </button>
          ))}
        </div>

        {newObject === null ? (
          <div className="flex items-end gap-2">
            <Select
              label="Об'єкт"
              required
              containerClassName="flex-1"
              value={values.work_object_id}
              onChange={(e) => set("work_object_id", e.target.value)}
              error={errors.work_object_id}
            >
              <option value="">
                {available.length
                  ? "Оберіть об'єкт"
                  : "Немає об'єктів — створіть новий"}
              </option>
              {available.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                  {o.status === "archived" ? " (архів)" : ""}
                </option>
              ))}
            </Select>
            <Button
              variant="secondary"
              size="md"
              className="mb-px w-10 px-0"
              icon={<Plus className="size-4 shrink-0" />}
              onClick={() => setNewObject("")}
              aria-label="Новий об'єкт"
              title="Новий об'єкт"
            />
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <Input
              label="Новий об'єкт"
              containerClassName="flex-1"
              placeholder="Назва об'єкта"
              value={newObject}
              autoFocus
              onChange={(e) => setNewObject(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void createObject();
                }
              }}
            />
            <Button
              variant="secondary"
              onClick={() => setNewObject(null)}
              disabled={creatingObject}
            >
              Скасувати
            </Button>
            <Button
              onClick={createObject}
              loading={creatingObject}
              disabled={!newObject.trim()}
            >
              Створити
            </Button>
          </div>
        )}

        <Textarea
          label="Коментар (необов'язково)"
          rows={2}
          maxLength={1000}
          value={values.comment}
          onChange={(e) => set("comment", e.target.value)}
          error={errors.comment}
          placeholder="Що робили"
        />
      </form>
    </Modal>
  );
}
