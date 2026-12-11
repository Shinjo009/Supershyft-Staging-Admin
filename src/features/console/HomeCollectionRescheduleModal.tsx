import { useState, useMemo } from "react";
import { Loader2, CheckCircle2, MapPin, Calendar, Lock, RefreshCw } from "lucide-react";
import { Modal } from "../../shared/ui/Modal";
import { consoleApi, getApiError, type Participant } from "../../lib/api";
import { isParticipantUnpaid, PARTICIPANT_UNPAID_TOOLTIP } from "../../lib/participantPaid";
import { usePermissions } from "../../contexts/PermissionContext";
import {
  diagnosticProviderLabel,
  formatHomeCollectionDate,
  getNextLocalDates,
  isOrangeHealthProvider,
} from "./homeCollectionUi";

interface Props {
  open: boolean;
  onClose: () => void;
  engagementId: number;
  participant: Participant;
  diagnosticProvider?: string | null;
  paymentType?: string | null;
  onRescheduled: (result: {
    booking_id: string;
    engagement_date: string | null;
    slot_start_time: string | null;
  }) => void;
}

type Step = 1 | 2 | 3 | 4;

const STEP_LABELS = [
  { step: 1 as Step, label: "Address", icon: MapPin },
  { step: 2 as Step, label: "Slot", icon: Calendar },
  { step: 3 as Step, label: "Confirm", icon: Lock },
  { step: 4 as Step, label: "Done", icon: CheckCircle2 },
];

interface SlotItem {
  end_time?: string;
  slot_date?: string;
  slot_time?: string;
  stm_id?: string;
}

function fullName(p: Participant): string {
  return [p.first_name, p.last_name].filter(Boolean).join(" ") || "—";
}

export function HomeCollectionRescheduleModal({
  open,
  onClose,
  engagementId,
  participant,
  diagnosticProvider,
  paymentType,
  onRescheduled,
}: Props) {
  const { canEditTask } = usePermissions();
  const mayEditConsole = canEditTask("engagement_console", "bookings");
  const [step, setStep] = useState<Step>(1);

  const [addressLine, setAddressLine] = useState(participant.address ?? "");
  const [landmark, setLandmark] = useState(participant.landmark ?? "");
  const [city, setCity] = useState(participant.city ?? "");
  const [pincode, setPincode] = useState(participant.pin_code ?? "");
  // Labs reschedule time only; the booked address can't change here (cancel and rebook instead).
  const addressLocked = Boolean(participant.address?.trim());
  const [step1Loading, setStep1Loading] = useState(false);
  const [step1Error, setStep1Error] = useState<string | null>(null);

  const availableDates = useMemo(() => getNextLocalDates(10), []);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [slotsPartnerMessage, setSlotsPartnerMessage] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);
  const [lockLoading, setLockLoading] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);

  const [rescheduleReason, setRescheduleReason] = useState("");
  const [rescheduleExplanation, setRescheduleExplanation] = useState("");
  const [rescheduleLoading, setRescheduleLoading] = useState(false);
  const isOrangeRescheduleForm = isOrangeHealthProvider(diagnosticProvider);
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  const [bookingId, setBookingId] = useState<string | null>(null);
  const paymentBlocked = isParticipantUnpaid(paymentType, participant);

  const handleCheckServiceability = async () => {
    if (paymentBlocked) return;
    if (!addressLine.trim()) {
      setStep1Error("Address is required.");
      return;
    }
    if (!city.trim()) {
      setStep1Error("City is required.");
      return;
    }
    if (!pincode.trim()) {
      setStep1Error("Pincode is required.");
      return;
    }

    setStep1Loading(true);
    setStep1Error(null);
    try {
      await consoleApi.checkHomeCollectionServiceAvailability(engagementId, participant.user_id, {
        address_line: addressLine.trim(),
        landmark: landmark.trim() || undefined,
        city: city.trim(),
        pincode: pincode.trim(),
        for_reschedule: true,
      });
      setStep(2);
    } catch (err) {
      setStep1Error(getApiError(err));
    } finally {
      setStep1Loading(false);
    }
  };

  const handleFetchSlots = async (dateStr: string) => {
    setSelectedDate(dateStr);
    setSelectedSlot(null);
    setSlotsLoading(true);
    setSlotsError(null);
    setSlots([]);
    setSlotsPartnerMessage(null);
    try {
      const res = await consoleApi.getHomeCollectionAvailableSlots(engagementId, participant.user_id, {
        blood_collection_date: dateStr,
      });
      const data = res.data.data;
      setSlots(data.slots ?? []);
      setSlotsPartnerMessage(data.partner_message ?? null);
    } catch (err) {
      setSlotsError(getApiError(err));
    } finally {
      setSlotsLoading(false);
    }
  };

  const handleLockSlot = async () => {
    if (!selectedSlot || !selectedDate) return;
    setLockLoading(true);
    setLockError(null);
    try {
      await consoleApi.lockHomeCollectionSlot(engagementId, participant.user_id, {
        blood_collection_date: selectedDate,
        blood_collection_time_slot_id: selectedSlot.stm_id ?? "",
        blood_collection_time_slot: selectedSlot.slot_time ?? "",
      });
      setStep(3);
    } catch (err) {
      setLockError(getApiError(err));
    } finally {
      setLockLoading(false);
    }
  };

  const handleReschedule = async () => {
    if (!selectedSlot || !selectedDate) return;
    const reason = rescheduleReason.trim();
    const explanation = rescheduleExplanation.trim();
    if (!reason) {
      setRescheduleError("Reschedule reason is required.");
      return;
    }
    if (isOrangeRescheduleForm && !explanation) {
      setRescheduleError("Reschedule explanation is required.");
      return;
    }
    setRescheduleLoading(true);
    setRescheduleError(null);
    try {
      const res = await consoleApi.rescheduleHomeCollection(engagementId, participant.user_id, {
        blood_collection_date: selectedDate,
        blood_collection_time_slot_id: selectedSlot.stm_id ?? "",
        blood_collection_time_slot: selectedSlot.slot_time ?? "",
        reschedule_reason: reason,
        ...(isOrangeRescheduleForm ? { reschedule_explanation: explanation } : {}),
      });
      const data = res.data.data;
      const bid = data.booking_id ?? "";
      setBookingId(bid);
      setStep(4);
      onRescheduled({
        booking_id: bid,
        engagement_date: data.blood_collection_date ?? selectedDate,
        slot_start_time: data.slot_start_time ?? selectedSlot.slot_time ?? null,
      });
    } catch (err) {
      setRescheduleError(getApiError(err));
    } finally {
      setRescheduleLoading(false);
    }
  };

  const handleClose = () => {
    setStep(1);
    setStep1Error(null);
    setSlotsError(null);
    setLockError(null);
    setRescheduleError(null);
    setSlots([]);
    setSelectedDate(null);
    setSelectedSlot(null);
    setRescheduleReason("");
    setRescheduleExplanation("");
    setBookingId(null);
    onClose();
  };

  if (paymentBlocked) {
    return (
      <Modal
        open={open && mayEditConsole}
        onClose={handleClose}
        title="Reschedule Home Collection"
        maxWidthClassName="max-w-xl"
      >
        <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {PARTICIPANT_UNPAID_TOOLTIP}
        </p>
        <div className="flex justify-end pt-4">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-700 hover:bg-zinc-50"
          >
            Close
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open && mayEditConsole}
      onClose={handleClose}
      title="Reschedule Home Collection"
      maxWidthClassName="max-w-xl"
    >
      <div className="space-y-5">
        <div className="space-y-1">
          <p className="text-sm text-zinc-600">
            Rescheduling for <span className="font-medium text-zinc-900">{fullName(participant)}</span>
          </p>
          <p className="text-xs text-zinc-500">
            Home collection via{" "}
            <span className="font-medium text-zinc-700">
              {diagnosticProviderLabel(diagnosticProvider)}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1">
          {STEP_LABELS.map(({ step: s, label, icon: Icon }, idx) => {
            const isComplete = step > s;
            const isCurrent = step === s;
            return (
              <div key={s} className="flex items-center flex-1">
                <div className="flex flex-col items-center flex-1">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium transition-colors ${
                      isComplete
                        ? "bg-emerald-600 text-white"
                        : isCurrent
                          ? "bg-zinc-900 text-white"
                          : "bg-zinc-100 text-zinc-400"
                    }`}
                  >
                    {isComplete ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                  </div>
                  <span
                    className={`mt-1 text-xs ${isCurrent ? "font-medium text-zinc-900" : "text-zinc-400"}`}
                  >
                    {label}
                  </span>
                </div>
                {idx < STEP_LABELS.length - 1 && (
                  <div
                    className={`h-0.5 flex-1 -mt-4 ${step > s ? "bg-emerald-600" : "bg-zinc-200"}`}
                  />
                )}
              </div>
            );
          })}
        </div>

        {step === 1 && (
          <div className="space-y-3">
            {addressLocked && (
              <p className="text-xs text-zinc-500">
                Rescheduling keeps the booked address. To collect somewhere else, cancel this booking
                and book again.
              </p>
            )}
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">Address</label>
              <input
                type="text"
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                readOnly={addressLocked}
                placeholder="Enter full address"
                className={`w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 ${addressLocked ? "bg-zinc-50 text-zinc-600" : ""}`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">Landmark</label>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                readOnly={addressLocked}
                placeholder="Near..."
                className={`w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 ${addressLocked ? "bg-zinc-50 text-zinc-600" : ""}`}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                readOnly={addressLocked}
                  placeholder="City"
                  className={`w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 ${addressLocked ? "bg-zinc-50 text-zinc-600" : ""}`}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">Pincode</label>
                <input
                  type="text"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                readOnly={addressLocked}
                  placeholder="Pincode"
                  className={`w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 ${addressLocked ? "bg-zinc-50 text-zinc-600" : ""}`}
                />
              </div>
            </div>
            {step1Error && <p className="text-sm text-red-600">{step1Error}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleCheckServiceability()}
                disabled={step1Loading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-60"
              >
                {step1Loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Check Availability
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-2">Select Date</label>
              <div className="flex flex-wrap gap-2">
                {availableDates.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => void handleFetchSlots(d)}
                    className={`px-3 py-1.5 rounded-lg border text-sm transition-colors ${
                      selectedDate === d
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                    }`}
                  >
                    {formatHomeCollectionDate(d)}
                  </button>
                ))}
              </div>
            </div>

            {slotsLoading && (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
              </div>
            )}

            {slotsError && <p className="text-sm text-red-600">{slotsError}</p>}

            {!slotsLoading && slots.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-2">Available Slots</label>
                <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                  {slots.map((slot) => (
                    <button
                      key={slot.stm_id}
                      type="button"
                      onClick={() => setSelectedSlot(slot)}
                      className={`px-3 py-2 rounded-lg border text-sm text-center transition-colors ${
                        selectedSlot?.stm_id === slot.stm_id
                          ? "border-zinc-900 bg-zinc-900 text-white"
                          : "border-zinc-200 text-zinc-700 hover:bg-zinc-50"
                      }`}
                    >
                      {slot.slot_time ?? "—"}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!slotsLoading && selectedDate && slots.length === 0 && !slotsError && (
              <div className="text-sm text-zinc-500 text-center py-4 space-y-1">
                <p>
                  No slots available from {diagnosticProviderLabel(diagnosticProvider)} for this
                  date.
                </p>
                {slotsPartnerMessage && (
                  <p className="text-xs text-zinc-400">{slotsPartnerMessage}</p>
                )}
              </div>
            )}

            {lockError && <p className="text-sm text-red-600">{lockError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleLockSlot()}
                disabled={!selectedSlot || lockLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-60"
              >
                {lockLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <Lock className="w-4 h-4" />
                Lock Slot
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 text-sm text-zinc-700">
              {selectedDate && (
                <p>
                  <span className="font-medium">Date:</span> {formatHomeCollectionDate(selectedDate)}
                </p>
              )}
              <p>
                <span className="font-medium">Time:</span> {selectedSlot?.slot_time ?? "—"}
              </p>
            </div>
            {isOrangeRescheduleForm ? (
              <>
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Reschedule reason
                  </label>
                  <textarea
                    value={rescheduleReason}
                    onChange={(e) => setRescheduleReason(e.target.value)}
                    rows={2}
                    placeholder="Short reason for rescheduling"
                    className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Reschedule explanation
                  </label>
                  <textarea
                    value={rescheduleExplanation}
                    onChange={(e) => setRescheduleExplanation(e.target.value)}
                    rows={3}
                    placeholder="Additional details for Orange Health"
                    className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">
                  Reschedule reason
                </label>
                <textarea
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  rows={3}
                  placeholder="Why is this collection being rescheduled?"
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                />
              </div>
            )}
            {rescheduleError && <p className="text-sm text-red-600">{rescheduleError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleReschedule()}
                disabled={rescheduleLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:opacity-60"
              >
                {rescheduleLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <RefreshCw className="w-4 h-4" />
                Confirm Reschedule
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4 text-center py-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <div>
              <h4 className="text-lg font-medium text-zinc-900">Booking Rescheduled</h4>
              <p className="text-sm text-zinc-600 mt-1">
                Home collection has been rescheduled successfully.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1">
              <div>
                <span className="text-xs font-medium text-emerald-700 uppercase tracking-wider">
                  Booking ID
                </span>
                <p className="text-lg font-mono font-semibold text-emerald-900 mt-0.5">{bookingId}</p>
              </div>
              {selectedDate && (
                <p className="text-sm text-emerald-800">
                  {formatHomeCollectionDate(selectedDate)} · {selectedSlot?.slot_time ?? "—"}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="px-6 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
