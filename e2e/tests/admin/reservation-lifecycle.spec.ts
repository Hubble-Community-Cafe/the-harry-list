import { test, expect } from '@playwright/test';
import { ReservationFormPage } from '../../pages/ReservationFormPage';
import { resetBackend, seedReservation, seedAdmin } from '../../fixtures/backend';
import { clearMailbox, waitForEmailTo } from '../../fixtures/mailpit';
import { captureScreenshot, attachHtml } from '../../fixtures/evidence';
import { PUBLIC_BASE_URL } from '../../playwright.config';

/**
 * Full reservation lifecycle through the real admin UI:
 *   submit (public) -> appears in admin list -> confirm -> edit -> remove.
 * Split into two tests so each is a focused, readable journey.
 */
test.describe('admin: reservation lifecycle', () => {
  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
    // The admin SPA authenticates as e2e-admin (docker-compose.e2e.yml).
    await seedAdmin(request);
  });

  test('a public submission appears in the admin list and can be confirmed', async ({ page, request }, testInfo) => {
    const title = `Lifecycle Booking ${Date.now()}`;
    const guestEmail = 'lifecycle.guest@example.com';

    // 1) Guest submits via the public form (a concrete location so it can be confirmed).
    await page.goto(PUBLIC_BASE_URL);
    const form = new ReservationFormPage(page);
    await expect(page.getByText('Contact information')).toBeVisible();
    await form.completeBooking({
      contact: { name: 'Lifecycle Guest', email: guestEmail },
      activity: { title, date: '2030-11-20' },
      location: 'HUBBLE',
      seating: 'INSIDE',
      payment: 'People pay individually',
    });
    await expect(page.getByText('Request received')).toBeVisible();
    await clearMailbox(request); // isolate the confirmation email from the submission emails

    // 2) It shows up in the admin reservations list as PENDING.
    await page.goto('/reservations');
    await page.getByPlaceholder(/Search by name/).fill(title);
    const row = page.getByTestId('reservation-row').filter({ hasText: title });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Pending');
    await captureScreenshot(testInfo, page, '1-appears-in-admin-list');

    // 3) Open it and confirm via the UI.
    await row.click();
    await expect(page.getByTestId('reservation-status')).toContainText('Pending');
    await page.getByTestId('confirm-reservation').click();
    await page.getByTestId('confirm-dialog-submit').click();
    await expect(page.getByTestId('reservation-status')).toContainText('Confirmed');
    // Staff see what happened, including that the guest is emailed.
    await expect(page.getByTestId('action-notice')).toContainText('Reservation confirmed. An email goes to');
    await captureScreenshot(testInfo, page, '2-confirmed-in-admin');

    // 4) The guest receives the confirmation email.
    const mail = await waitForEmailTo(request, guestEmail);
    await attachHtml(testInfo, 'confirmation-email.html', mail.HTML);
  });

  test('an editor can edit and then remove a reservation', async ({ page, request }, testInfo) => {
    await seedReservation(request, {
      contactName: 'Edit Guest',
      email: 'edit.guest@example.com',
      eventTitle: 'Editable Booking',
      description: 'To be edited and removed',
      eventDate: '2030-11-21',
      startTime: '14:00',
      endTime: '16:00',
      expectedGuests: 10,
      location: 'HUBBLE',
      seatingArea: 'INSIDE',
      paymentOption: 'INDIVIDUAL',
      status: 'PENDING',
    });

    // Open it from the list (so the admin SPA is fully booted with the role loaded,
    // rather than deep-linking into the detail page before the role resolves).
    await page.goto('/reservations');
    await page.getByPlaceholder(/Search by name/).fill('Editable Booking');
    const row = page.getByTestId('reservation-row').filter({ hasText: 'Editable Booking' });
    await expect(row).toHaveCount(1);
    await row.click();
    await expect(page.getByTestId('reservation-status')).toContainText('Pending');

    // The inside/outside seating area is visible in read mode (#292): staff no longer
    // have to open the editor to find out where the reservation is seated.
    await expect(page.getByTestId('seating-area-badge')).toContainText('Inside');

    // Edit the guest count.
    await page.getByTestId('edit-reservation').click();
    // The "send update email" notification defaults to OFF: editing should be silent
    // unless the editor explicitly opts in.
    await expect(
      page.getByRole('checkbox', { name: /send email notification about changes/i })
    ).not.toBeChecked();
    await page.getByTestId('edit-guests').fill('137');
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('edit-save')).toHaveCount(0); // edit mode closed
    // The new guest count shows in the details (it also appears in the history timeline,
    // hence .first()).
    await expect(page.getByText('137').first()).toBeVisible();
    await captureScreenshot(testInfo, page, '1-edited-guests');

    // Remove it: reject (PENDING -> REJECTED), then delete.
    await page.getByTestId('reject-reservation').click();
    await page.getByTestId('reject-dialog-submit').click();
    await expect(page.getByTestId('reservation-status')).toContainText('Rejected');
    await page.getByTestId('remove-reservation').click();
    await expect(page.getByRole('alertdialog', { name: 'Delete this reservation permanently?' })).toBeVisible();
    await page.getByTestId('delete-dialog-submit').click();

    // Back on the list and the reservation is gone.
    await expect(page).toHaveURL(/\/reservations$/);
    await expect(page.getByTestId('reservation-row').filter({ hasText: 'Editable Booking' })).toHaveCount(0);
    await captureScreenshot(testInfo, page, '2-removed');
  });

  test('an editor can add a missing PO number to a TU/e invoice', async ({ page, request }, testInfo) => {
    // Booked before the PO number was asked for, so staff fill it in later.
    await seedReservation(request, {
      contactName: 'Invoice Guest',
      email: 'invoice.guest@example.com',
      eventTitle: 'TU/e Invoice Booking',
      description: 'Paid by invoice',
      eventDate: '2030-11-22',
      startTime: '14:00',
      endTime: '16:00',
      expectedGuests: 30,
      location: 'HUBBLE',
      seatingArea: 'INSIDE',
      paymentOption: 'INVOICE',
      invoiceType: 'TUE',
      costCenter: 'CC-12345',
      status: 'CONFIRMED',
    });

    await page.goto('/reservations');
    await page.getByPlaceholder(/Search by name/).fill('TU/e Invoice Booking');
    await page.getByTestId('reservation-row').filter({ hasText: 'TU/e Invoice Booking' }).click();
    await expect(page.getByText('CC-12345')).toBeVisible();
    await expect(page.getByText('PO number', { exact: true })).toHaveCount(0);

    await page.getByTestId('edit-reservation').click();
    await page.getByLabel('PO number').fill('PO-67890');
    await captureScreenshot(testInfo, page, '1-po-number-in-editor');
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('edit-save')).toHaveCount(0);

    // Stored: still there after a reload, and named in words in the change history.
    await page.reload();
    await expect(page.getByText('PO number', { exact: true })).toBeVisible();
    await expect(page.getByText('PO-67890').first()).toBeVisible();
    await expect(page.getByText('Purchase order number')).toBeVisible();
    await captureScreenshot(testInfo, page, '2-po-number-saved');
  });

  test('a rejected reservation can be moved back to pending and confirmed', async ({ page, request }, testInfo) => {
    // A rejected event whose date/location changed: staff reopen it rather than
    // asking the customer to re-submit everything.
    await seedReservation(request, {
      contactName: 'Reopen Guest',
      email: 'reopen.guest@example.com',
      eventTitle: 'Reopenable Booking',
      description: 'Rejected, then revived',
      eventDate: '2030-12-05',
      startTime: '18:00',
      endTime: '20:00',
      expectedGuests: 20,
      location: 'HUBBLE',
      seatingArea: 'INSIDE',
      paymentOption: 'INDIVIDUAL',
      status: 'REJECTED',
    });

    await page.goto('/reservations');
    await page.getByPlaceholder(/Search by name/).fill('Reopenable Booking');
    const row = page.getByTestId('reservation-row').filter({ hasText: 'Reopenable Booking' });
    await expect(row).toHaveCount(1);
    await row.click();
    await expect(page.getByTestId('reservation-status')).toContainText('Rejected');
    await captureScreenshot(testInfo, page, '1-rejected');

    // Move it back to pending (email stays off: internal correction).
    await page.getByTestId('reopen-reservation').click();
    await page.getByTestId('reopen-dialog-submit').click();
    await expect(page.getByTestId('reservation-status')).toContainText('Pending');
    await captureScreenshot(testInfo, page, '2-back-to-pending');

    // Now pending, it offers confirm/reject again and can be confirmed straight away.
    await page.getByTestId('confirm-reservation').click();
    await page.getByTestId('confirm-dialog-submit').click();
    await expect(page.getByTestId('reservation-status')).toContainText('Confirmed');
    await captureScreenshot(testInfo, page, '3-confirmed-after-reopen');
  });

  test('a cancelled reservation can be moved back to pending', async ({ page, request }, testInfo) => {
    // The customer cancelled, then changed their mind: staff reopen the same reservation.
    await seedReservation(request, {
      contactName: 'Cancel Guest',
      email: 'cancel.guest@example.com',
      eventTitle: 'Cancelled Booking',
      description: 'Cancelled, then revived',
      eventDate: '2030-12-06',
      startTime: '18:00',
      endTime: '20:00',
      expectedGuests: 20,
      location: 'HUBBLE',
      seatingArea: 'INSIDE',
      paymentOption: 'INDIVIDUAL',
      status: 'CONFIRMED',
    });

    await page.goto('/reservations');
    await page.getByPlaceholder(/Search by name/).fill('Cancelled Booking');
    const row = page.getByTestId('reservation-row').filter({ hasText: 'Cancelled Booking' });
    await expect(row).toHaveCount(1);
    await row.click();
    await expect(page.getByTestId('reservation-status')).toContainText('Confirmed');

    await page.getByTestId('cancel-reservation').click();
    await page.getByTestId('cancel-dialog-submit').click();
    await expect(page.getByTestId('reservation-status')).toContainText('Cancelled');
    await captureScreenshot(testInfo, page, '1-cancelled');

    await page.getByTestId('reopen-reservation').click();
    await expect(page.getByText(/Move this cancelled reservation back/)).toBeVisible();
    await page.getByTestId('reopen-dialog-submit').click();
    await expect(page.getByTestId('reservation-status')).toContainText('Pending');
    await expect(page.getByTestId('confirm-reservation')).toBeVisible();
    await captureScreenshot(testInfo, page, '2-back-to-pending');
  });
});
