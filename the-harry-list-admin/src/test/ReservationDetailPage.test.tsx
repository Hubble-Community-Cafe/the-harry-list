import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderInDataRouter } from './renderInDataRouter';
import { ReservationDetailPage } from '../pages/ReservationDetailPage';

vi.mock('@azure/msal-react', () => ({
  useMsal: () => ({ accounts: [{ name: 'Staff Member' }] }),
}));

vi.mock('../lib/usePermissions', () => ({
  usePermissions: () => ({ canUpdateReservations: true }),
}));

const { sampleReservation, sampleAuditLog } = vi.hoisted(() => ({
  sampleReservation: {
    id: 1,
    eventTitle: 'Birthday Party',
    contactName: 'John Doe',
    email: 'john@example.com',
    status: 'CONFIRMED',
    eventDate: '2026-07-01',
    startTime: '14:00:00',
    endTime: '17:00:00',
    location: 'HUBBLE',
    expectedGuests: 25,
    confirmationNumber: 'ABC123',
    seatingArea: 'INSIDE',
    paymentOption: 'INDIVIDUAL',
    specialActivities: [],
  },
  sampleAuditLog: [
    {
      id: 10,
      entityType: 'RESERVATION',
      entityId: 1,
      entityLabel: 'ABC123 - Birthday Party',
      action: 'STATUS_CHANGE',
      actorOid: 'oid-1',
      actorEmail: 'staff@example.com',
      actorName: 'Staff Member',
      changes: [{ field: 'status', oldValue: 'PENDING', newValue: 'CONFIRMED' }],
      summary: 'Status changed',
      createdAt: '2026-06-01T12:00:00',
    },
  ],
}));

vi.mock('../lib/api', () => ({
  fetchReservation: vi.fn().mockResolvedValue(sampleReservation),
  fetchReservationAuditLog: vi.fn().mockResolvedValue(sampleAuditLog),
  updateReservationStatus: vi.fn(),
  deleteReservation: vi.fn(),
  updateReservation: vi.fn(),
  updateCateringArranged: vi.fn(),
  fetchEmailAttachments: vi.fn().mockResolvedValue([]),
  fetchCateringEmailPreview: vi.fn(),
  sendCateringEmail: vi.fn(),
}));

import { fetchReservationAuditLog, fetchReservation, updateReservationStatus, updateReservation, fetchCateringEmailPreview } from '../lib/api';

const DEFAULT_REJECTION_MESSAGE =
  'Unfortunately we cannot host you since we do not have any places left at this time';

const renderPage = () =>
  renderInDataRouter(<ReservationDetailPage />, { path: '/reservations/:id', initialEntry: '/reservations/1' });

describe('ReservationDetailPage: change history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the change history with actor, action and field diffs', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Change history')).toBeInTheDocument();
    }, { timeout: 3000 });

    expect(screen.getByText('Status changed')).toBeInTheDocument();
    expect(screen.getByText('Staff Member')).toBeInTheDocument();
    // Field-level diff: status PENDING -> CONFIRMED
    expect(screen.getAllByText('Status').length).toBeGreaterThan(0);
    expect(screen.getByText('Pending')).toBeInTheDocument();
    // CONFIRMED also appears in the status badge, so assert at least one occurrence (the diff).
    expect(screen.getAllByText('Confirmed').length).toBeGreaterThan(0);
  });

  it('shows an empty state and never crashes when the audit log fails to load', async () => {
    vi.mocked(fetchReservationAuditLog).mockRejectedValueOnce(new Error('boom'));

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('No changes recorded yet.')).toBeInTheDocument();
    }, { timeout: 3000 });

    // The rest of the page still renders.
    expect(screen.getByText('Birthday Party')).toBeInTheDocument();
  });
});

describe('ReservationDetailPage: custom email message', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('pre-fills the editable default rejection message and sends it', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'PENDING' });
    vi.mocked(updateReservationStatus).mockResolvedValueOnce({ ...sampleReservation, status: 'REJECTED' });

    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByRole('button', { name: /^Reject$/ }));

    const textarea = await screen.findByPlaceholderText(/shaded spot/i);
    expect(textarea).toHaveValue(DEFAULT_REJECTION_MESSAGE);

    fireEvent.click(screen.getByRole('button', { name: /Yes, Reject Reservation/ }));

    await waitFor(() =>
      expect(updateReservationStatus).toHaveBeenCalledWith(
        1, 'REJECTED', 'Staff Member', true, DEFAULT_REJECTION_MESSAGE));
  });

  it('sends a typed message when confirming', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'PENDING' });
    vi.mocked(updateReservationStatus).mockResolvedValueOnce({ ...sampleReservation, status: 'CONFIRMED' });

    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByRole('button', { name: /^Confirm$/ }));

    const textarea = await screen.findByPlaceholderText(/shaded spot/i);
    expect(textarea).toHaveValue(''); // no default for confirmations
    fireEvent.change(textarea, { target: { value: 'We saved you a spot in the shade!' } });

    fireEvent.click(screen.getByRole('button', { name: /Yes, Confirm Reservation/ }));

    await waitFor(() =>
      expect(updateReservationStatus).toHaveBeenCalledWith(
        1, 'CONFIRMED', 'Staff Member', true, 'We saved you a spot in the shade!'));
  });

  it('hides the message field when email notification is turned off', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'PENDING' });

    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByRole('checkbox')); // turn off "send email notification"
    fireEvent.click(screen.getByRole('button', { name: /^Reject$/ }));

    expect(screen.queryByPlaceholderText(/shaded spot/i)).not.toBeInTheDocument();
  });
});

describe('ReservationDetailPage: reopen rejected or cancelled reservation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a "Move back to pending" action for rejected reservations', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'REJECTED' });

    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

    expect(screen.getByTestId('reopen-reservation')).toBeInTheDocument();
    // A rejected reservation has no confirm/reject/cancel actions.
    expect(screen.queryByTestId('confirm-reservation')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cancel-reservation')).not.toBeInTheDocument();
  });

  it('hides the "Send catering options" action for rejected reservations', async () => {
    const cateringActivities = ['EAT_CATERING'];
    // A catering reservation that is still pending offers the catering email...
    vi.mocked(fetchReservation).mockResolvedValueOnce({
      ...sampleReservation, status: 'PENDING', specialActivities: cateringActivities,
    });
    const { unmount } = renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });
    expect(screen.getByRole('button', { name: /Send catering options/i })).toBeInTheDocument();
    unmount();

    // ...but once rejected, there's nothing left to cater, so the action is gone.
    vi.mocked(fetchReservation).mockResolvedValueOnce({
      ...sampleReservation, status: 'REJECTED', specialActivities: cateringActivities,
    });
    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });
    expect(screen.queryByRole('button', { name: /Send catering options/i })).not.toBeInTheDocument();
  });

  it('offers "Move back to pending" for cancelled reservations too', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'CANCELLED' });
    vi.mocked(updateReservationStatus).mockResolvedValueOnce({ ...sampleReservation, status: 'PENDING' });

    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByTestId('reopen-reservation'));
    expect(screen.getByText(/Move this cancelled reservation back/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('reopen-dialog-submit'));

    await waitFor(() =>
      expect(updateReservationStatus).toHaveBeenCalledWith(1, 'PENDING', 'Staff Member', false, undefined));
  });

  it('does not show the reopen action for pending or confirmed reservations', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'PENDING' });
    const { unmount } = renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });
    expect(screen.queryByTestId('reopen-reservation')).not.toBeInTheDocument();
    unmount();

    // sampleReservation defaults to CONFIRMED.
    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

    expect(screen.queryByTestId('reopen-reservation')).not.toBeInTheDocument();
  });

  it('moves a rejected reservation back to PENDING without emailing by default', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'REJECTED' });
    vi.mocked(updateReservationStatus).mockResolvedValueOnce({ ...sampleReservation, status: 'PENDING' });

    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByTestId('reopen-reservation'));
    // Email is opt-in for this action, so the message field stays hidden.
    expect(screen.queryByPlaceholderText(/shaded spot/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('reopen-dialog-submit'));

    await waitFor(() =>
      expect(updateReservationStatus).toHaveBeenCalledWith(1, 'PENDING', 'Staff Member', false, undefined));

    // The badge reflects the new status.
    await waitFor(() => expect(screen.getByTestId('reservation-status')).toHaveTextContent('Pending'));
  });

  it('sends a status email and message when the editor opts in', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'REJECTED' });
    vi.mocked(updateReservationStatus).mockResolvedValueOnce({ ...sampleReservation, status: 'PENDING' });

    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByTestId('reopen-reservation'));
    // Opt back in to the email.
    fireEvent.click(screen.getByRole('checkbox', { name: /send email notification to customer/i }));

    const textarea = await screen.findByPlaceholderText(/shaded spot/i);
    fireEvent.change(textarea, { target: { value: 'Good news: a slot opened up!' } });

    fireEvent.click(screen.getByTestId('reopen-dialog-submit'));

    await waitFor(() =>
      expect(updateReservationStatus).toHaveBeenCalledWith(
        1, 'PENDING', 'Staff Member', true, 'Good news: a slot opened up!'));
  });
});

describe('ReservationDetailPage: seating area indicator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows an "Inside" badge in read mode without opening the editor', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, seatingArea: 'INSIDE' });

    renderPage();

    const badge = await screen.findByTestId('seating-area-badge', {}, { timeout: 3000 });
    expect(badge).toHaveTextContent('Inside');
  });

  it('shows an "Outside" badge in read mode', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, seatingArea: 'OUTSIDE' });

    renderPage();

    const badge = await screen.findByTestId('seating-area-badge', {}, { timeout: 3000 });
    expect(badge).toHaveTextContent('Outside');
  });

  it('hides the badge when no seating area is stored', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, seatingArea: undefined });

    renderPage();
    await waitFor(() => expect(screen.getByText('Birthday Party')).toBeInTheDocument(), { timeout: 3000 });

    expect(screen.queryByTestId('seating-area-badge')).not.toBeInTheDocument();
  });
});

describe('ReservationDetailPage: retired status and activity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers no "Mark Completed" action on a confirmed reservation', async () => {
    // COMPLETED was removed in 1.12.0; the backend now rejects it with a 400.
    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

    expect(screen.queryByRole('button', { name: /Mark Completed/i })).not.toBeInTheDocument();
    // The other confirmed-state action is still there, so this is not a rendering accident.
    expect(screen.getByTestId('cancel-reservation')).toBeInTheDocument();
  });

  it('does not offer the retired private-event activity when editing', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByTestId('edit-reservation')).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTestId('edit-reservation'));
    await screen.findByTestId('edit-save');

    expect(screen.queryByRole('button', { name: /Private Event/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Graduation/i })).toBeInTheDocument();
  });

  it('still shows the retired activity when the reservation was booked with it', async () => {
    // A private event booked before the retirement must stay visible and removable,
    // otherwise staff would carry an invisible value through every save.
    vi.mocked(fetchReservation).mockResolvedValueOnce({
      ...sampleReservation,
      specialActivities: ['PRIVATE_EVENT'],
    });

    renderPage();
    await waitFor(() => expect(screen.getByTestId('edit-reservation')).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTestId('edit-reservation'));
    await screen.findByTestId('edit-save');

    expect(screen.getByRole('button', { name: /Private Event \(retired\)/i })).toBeInTheDocument();
  });
});

describe('ReservationDetailPage: edit email default', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('defaults the "send update email" checkbox to off when editing', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByTestId('edit-reservation')).toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByTestId('edit-reservation'));

    const sendEmailCheckbox = await screen.findByRole('checkbox', {
      name: /send email notification about changes/i,
    });
    expect(sendEmailCheckbox).not.toBeChecked();
  });

  it('names every edit field by its label and says which activities are selected', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByTestId('edit-reservation')).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTestId('edit-reservation'));
    await screen.findByTestId('edit-save');

    for (const label of ['Contact name', 'Email', 'Phone', 'Organization', 'Event title', 'Expected guests',
      'Event date', 'Start time', 'End time', 'Description', 'Location', 'Seating area', 'Payment method',
      'Comments']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText(/Internal notes/)).toBeInTheDocument();

    const activities = screen.getByRole('group', { name: 'Special activities' });
    for (const toggle of within(activities).getAllByRole('button')) {
      expect(toggle).toHaveAttribute('aria-pressed');
    }
  });

  it('saves an edit with sendEmail=false unless the box is ticked', async () => {
    vi.mocked(updateReservation).mockResolvedValueOnce(sampleReservation);

    renderPage();
    await waitFor(() => expect(screen.getByTestId('edit-reservation')).toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByTestId('edit-reservation'));
    await screen.findByTestId('edit-save');
    fireEvent.click(screen.getByTestId('edit-save'));

    await waitFor(() =>
      expect(updateReservation).toHaveBeenCalledWith(1, expect.any(Object), false, undefined));
  });

  // ==================== GUEST COUNT (regression) ====================

  it('renders a reservation whose guest count is missing instead of crashing', async () => {
    // A row saved before the guest count was mandatory. An unguarded
    // expectedGuests.toString() used to throw here and take the whole page down,
    // leaving no way to open the reservation and repair it.
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, expectedGuests: null });

    renderPage();

    await waitFor(() => expect(screen.getByText('Birthday Party')).toBeInTheDocument(), { timeout: 3000 });
    expect(screen.getByText('Not specified')).toBeInTheDocument();
  });

  it('never puts NaN in the guest count when the field is cleared', async () => {
    vi.mocked(updateReservation).mockResolvedValueOnce(sampleReservation);

    renderPage();
    await waitFor(() => expect(screen.getByTestId('edit-reservation')).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTestId('edit-reservation'));

    const guests = await screen.findByTestId('edit-guests');
    fireEvent.change(guests, { target: { value: '' } });
    fireEvent.click(screen.getByTestId('edit-save'));

    // NaN would serialise to null over the wire and silently blank the field.
    await waitFor(() => expect(updateReservation).toHaveBeenCalled());
    const payload = vi.mocked(updateReservation).mock.calls[0][1] as { expectedGuests?: number };
    expect(payload.expectedGuests).toBeUndefined();
    expect(Number.isNaN(payload.expectedGuests as number)).toBe(false);
  });

  it('keeps a valid guest count as an integer', async () => {
    vi.mocked(updateReservation).mockResolvedValueOnce(sampleReservation);

    renderPage();
    await waitFor(() => expect(screen.getByTestId('edit-reservation')).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTestId('edit-reservation'));

    const guests = await screen.findByTestId('edit-guests');
    fireEvent.change(guests, { target: { value: '137' } });
    fireEvent.click(screen.getByTestId('edit-save'));

    await waitFor(() => expect(updateReservation).toHaveBeenCalled());
    const payload = vi.mocked(updateReservation).mock.calls[0][1] as { expectedGuests?: number };
    expect(payload.expectedGuests).toBe(137);
  });
});

describe('ReservationDetailPage: unsaved edits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const openEditor = async () => {
    renderPage();
    await waitFor(() => expect(screen.getByTestId('edit-reservation')).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTestId('edit-reservation'));
    await screen.findByTestId('edit-save');
  };
  const changeGuests = () => fireEvent.change(screen.getByTestId('edit-guests'), { target: { value: '99' } });

  it('closes the editor with X at once when nothing changed', async () => {
    await openEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));
    expect(screen.queryByTestId('edit-save')).not.toBeInTheDocument();
    expect(screen.queryByText('Discard unsaved changes?')).not.toBeInTheDocument();
  });

  it('asks before closing with X after a change, and keeps the edit on "Keep editing"', async () => {
    await openEditor();
    changeGuests();

    fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));
    expect(screen.getByText('Discard unsaved changes?')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Keep editing'));
    expect(screen.getByTestId('edit-guests')).toHaveValue(99);
  });

  it('is a named dialog that asks on Escape after a change, and Escape on the question keeps editing', async () => {
    await openEditor();
    expect(screen.getByRole('dialog', { name: 'Edit reservation' })).toHaveAttribute('aria-modal', 'true');
    changeGuests();

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument();

    // Escape answers only the top dialog: the question closes, the editor and its input stay.
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('edit-guests')).toHaveValue(99);
  });

  it('closes on "Discard changes"', async () => {
    await openEditor();
    changeGuests();
    fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));
    fireEvent.click(screen.getByText('Discard changes'));
    expect(screen.queryByTestId('edit-save')).not.toBeInTheDocument();
  });

  it('closes with Cancel at once even after a change, since Cancel is an explicit discard', async () => {
    await openEditor();
    changeGuests();
    const editor = screen.getByRole('heading', { name: 'Edit reservation' }).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(editor).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('edit-save')).not.toBeInTheDocument();
    expect(screen.queryByText('Discard unsaved changes?')).not.toBeInTheDocument();
  });

  it('asks before leaving the page with unsaved edits', async () => {
    await openEditor();
    changeGuests();
    fireEvent.click(screen.getByRole('link', { name: /Back to/i }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    expect(screen.queryByTestId('other-page')).not.toBeInTheDocument();
  });
});

describe('ReservationDetailPage: catering email reply-to', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('pre-fills the reply-to with the inbox the backend is configured with', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({
      ...sampleReservation, status: 'PENDING', specialActivities: ['EAT_CATERING'],
    });
    vi.mocked(fetchCateringEmailPreview).mockResolvedValueOnce({
      subject: 'Catering options', body: '<p>menu</p>', defaultReplyTo: 'reservations@example.com',
    });

    renderPage();
    await waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByRole('button', { name: /Send catering options/i }));

    const replyTo = await screen.findByLabelText(/Reply-To Email/i);
    await waitFor(() => expect(replyTo).toHaveValue('reservations@example.com'));
    // No real inbox is suggested as an example.
    expect(replyTo).not.toHaveAttribute('placeholder', expect.stringContaining('events@'));
  });
});

describe('ReservationDetailPage: action feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const waitForActions = () =>
    waitFor(() => expect(screen.getByText('Actions')).toBeInTheDocument(), { timeout: 3000 });

  it('says what happened after a status change, including who gets an email', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'PENDING' });
    vi.mocked(updateReservationStatus).mockResolvedValueOnce({ ...sampleReservation, status: 'CONFIRMED' });
    renderPage();
    await waitForActions();

    fireEvent.click(screen.getByTestId('confirm-reservation'));
    fireEvent.click(screen.getByTestId('confirm-dialog-submit'));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Reservation confirmed. An email goes to john@example.com.');
  });

  it('keeps the page and shows the error inline when a status change fails', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'PENDING' });
    vi.mocked(updateReservationStatus).mockRejectedValueOnce(new Error('Server unavailable'));
    renderPage();
    await waitForActions();

    fireEvent.click(screen.getByTestId('confirm-reservation'));
    fireEvent.click(screen.getByTestId('confirm-dialog-submit'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Server unavailable');
    // The reservation is still on screen, not replaced by an error card.
    expect(screen.getByText('Birthday Party')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-reservation')).toBeInTheDocument();
  });

  it('gives the email setting back after the reopen dialog closes', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'REJECTED' });
    renderPage();
    await waitForActions();
    const emailBox = screen.getByRole('checkbox', { name: /send email notification to customer/i });
    expect(emailBox).toBeChecked();

    fireEvent.click(screen.getByTestId('reopen-reservation'));
    expect(emailBox).not.toBeChecked(); // reopening suggests no email
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));

    expect(emailBox).toBeChecked();
  });

  it('asks before a permanent delete, says it is permanent and whether an email goes out', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({ ...sampleReservation, status: 'CANCELLED' });
    renderPage();
    await waitForActions();

    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Delete this reservation permanently?' });
    expect(dialog).toHaveTextContent('"Birthday Party" and its history are removed for good. This cannot be undone.');
    expect(dialog).toHaveTextContent('The customer gets a cancellation email at john@example.com.');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('keeps the editor open with the input and the reason when saving fails', async () => {
    vi.mocked(updateReservation).mockRejectedValueOnce(new Error('Guest count too high'));
    renderPage();
    await waitFor(() => expect(screen.getByTestId('edit-reservation')).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTestId('edit-reservation'));
    await screen.findByTestId('edit-save');
    fireEvent.change(screen.getByTestId('edit-guests'), { target: { value: '99' } });

    fireEvent.click(screen.getByTestId('edit-save'));

    expect(await screen.findByTestId('edit-error')).toHaveTextContent('Not saved: Guest count too high');
    expect(screen.getByTestId('edit-guests')).toHaveValue(99);
    expect(screen.getByText('Birthday Party')).toBeInTheDocument();
  });
});

describe('ReservationDetailPage: PO number', () => {
  const tueInvoice = {
    ...sampleReservation, paymentOption: 'INVOICE', invoiceType: 'TUE',
    costCenter: '12345', purchaseOrderNumber: 'PO-67890',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const openEditor = async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce(tueInvoice);
    renderPage();
    fireEvent.click(await screen.findByTestId('edit-reservation', {}, { timeout: 3000 }));
    await screen.findByTestId('edit-save');
  };

  it('shows the PO number with the payment information', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce(tueInvoice);
    renderPage();

    expect(await screen.findByText('PO-67890', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText('PO number')).toBeInTheDocument();
  });

  it('keeps the stored PO number when saving another change', async () => {
    vi.mocked(updateReservation).mockResolvedValueOnce(tueInvoice);
    await openEditor();
    fireEvent.click(screen.getByTestId('edit-save'));

    await waitFor(() => expect(updateReservation).toHaveBeenCalledWith(
      1, expect.objectContaining({ purchaseOrderNumber: 'PO-67890' }), false, undefined));
  });

  it('saves a changed PO number', async () => {
    vi.mocked(updateReservation).mockResolvedValueOnce(tueInvoice);
    await openEditor();
    fireEvent.change(screen.getByLabelText('PO number'), { target: { value: 'PO-11111' } });
    fireEvent.click(screen.getByTestId('edit-save'));

    await waitFor(() => expect(updateReservation).toHaveBeenCalledWith(
      1, expect.objectContaining({ purchaseOrderNumber: 'PO-11111' }), false, undefined));
  });

  it('asks for a PO number only on TU/e invoices', async () => {
    await openEditor();
    expect(screen.getByLabelText('PO number')).toBeInTheDocument();

    for (const type of ['FONTYS', 'EXTERNAL']) {
      fireEvent.change(screen.getByLabelText('Invoice type'), { target: { value: type } });
      expect(screen.queryByLabelText('PO number')).not.toBeInTheDocument();
    }
  });
});

describe('ReservationDetailPage: readable values', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows words, not the stored codes, for status, location, payment and activities', async () => {
    vi.mocked(fetchReservation).mockResolvedValueOnce({
      ...sampleReservation, status: 'CONFIRMED', location: 'HUBBLE', paymentOption: 'ONE_PERSON',
      specialActivities: ['EAT_A_LA_CARTE'],
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('reservation-status')).toHaveTextContent('Confirmed'));

    expect(screen.getByText('One person pays at the end')).toBeInTheDocument();
    expect(screen.getAllByText('Hubble').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Eat a la carte')).toBeInTheDocument();
    for (const code of ['CONFIRMED', 'HUBBLE', 'ONE_PERSON', 'EAT A LA CARTE']) {
      expect(screen.queryByText(code)).not.toBeInTheDocument();
    }
  });
});
