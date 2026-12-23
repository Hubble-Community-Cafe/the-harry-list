package com.pimvanleeuwen.the_harry_list_backend.dto;

import com.pimvanleeuwen.the_harry_list_backend.model.*;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Set;

/**
 * DTO for public reservation submissions.
 * Includes ALTCHA proof-of-work payload for bot protection.
 */
@Builder
@Data
@AllArgsConstructor
@NoArgsConstructor
@ValidInvoiceDetails
public class PublicReservationRequest {

    // ===== ALTCHA proof-of-work payload =====
    private String altcha;

    // ===== Contact Information =====
    @NotBlank(message = "Name is required")
    @Size(max = 255, message = "Name must not exceed 255 characters")
    private String contactName;

    @NotBlank(message = "Email is required")
    @Email(message = "Must be a valid email address")
    @Size(max = 255, message = "Email must not exceed 255 characters")
    private String email;

    @Size(max = 50, message = "Phone number must not exceed 50 characters")
    private String phoneNumber;

    @Size(max = 255, message = "Organization name must not exceed 255 characters")
    private String organizationName;

    // ===== Event Details =====
    @NotBlank(message = "Event title is required")
    @Size(max = 255, message = "Event title must not exceed 255 characters")
    private String eventTitle;

    @NotBlank(message = "Description is required")
    @Size(max = 5000, message = "Description must not exceed 5000 characters")
    private String description;

    private Set<SpecialActivity> specialActivities;

    // @Positive alone permits null, so guard it explicitly. The public form's zod schema
    // already requires a number, but the endpoint must not depend on the client for this.
    @NotNull(message = "Number of guests is required")
    @Positive(message = "Number of guests must be positive")
    @Max(value = 500, message = "Please contact us directly for groups over 500 people")
    private Integer expectedGuests;

    // ===== Date and Time =====
    @NotNull(message = "Event date is required")
    private LocalDate eventDate;

    @NotNull(message = "Start time is required")
    private LocalTime startTime;

    @NotNull(message = "End time is required")
    private LocalTime endTime;

    @Size(max = 1000, message = "Long reservation reason must not exceed 1000 characters")
    private String longReservationReason;

    // ===== Location =====
    private BarLocation location;

    @NotNull(message = "Seating area is required")
    private SeatingArea seatingArea;

    // ===== Payment Information =====
    @NotNull(message = "Payment option is required")
    private PaymentOption paymentOption;

    private InvoiceType invoiceType;

    @Size(max = 100, message = "Cost centre must not exceed 100 characters")
    private String costCenter;

    @Size(max = 100, message = "PO number must not exceed 100 characters")
    private String purchaseOrderNumber;

    @Size(max = 255, message = "Invoice name must not exceed 255 characters")
    private String invoiceName;

    @Size(max = 500, message = "Invoice address must not exceed 500 characters")
    private String invoiceAddress;

    @Size(max = 1000, message = "Invoice remarks must not exceed 1000 characters")
    private String invoiceRemarks;

    // ===== Catering =====
    @Size(max = 1000, message = "Catering dietary notes must not exceed 1000 characters")
    private String cateringDietaryNotes;

    // ===== Additional Information =====
    @Size(max = 5000, message = "Comments must not exceed 5000 characters")
    private String comments;

    // The terms include consent to process the personal data in this request, so a submission
    // without it is refused here too, not only by the form.
    // @AssertTrue alone accepts null, so a request that leaves the field out needs @NotNull too.
    @NotNull(message = "You must accept the terms")
    @AssertTrue(message = "You must accept the terms")
    private Boolean termsAccepted;

    /**
     * Convert this public request to a Reservation DTO.
     */
    public Reservation toReservation() {
        return Reservation.builder()
                .contactName(contactName)
                .email(email)
                .phoneNumber(phoneNumber)
                .organizationName(organizationName)
                .eventTitle(eventTitle)
                .description(description)
                .specialActivities(specialActivities)
                .expectedGuests(expectedGuests)
                .eventDate(eventDate)
                .startTime(startTime)
                .endTime(endTime)
                .longReservationReason(longReservationReason)
                .location(location)
                .seatingArea(seatingArea)
                .paymentOption(paymentOption)
                .invoiceType(invoiceType)
                .costCenter(costCenter)
                .purchaseOrderNumber(purchaseOrderNumber)
                .invoiceName(invoiceName)
                .invoiceAddress(invoiceAddress)
                .invoiceRemarks(invoiceRemarks)
                .cateringDietaryNotes(cateringDietaryNotes)
                .comments(comments)
                .termsAccepted(termsAccepted)
                .build();
    }
}
