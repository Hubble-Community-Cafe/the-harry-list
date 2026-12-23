package com.pimvanleeuwen.the_harry_list_backend.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.pimvanleeuwen.the_harry_list_backend.LogCapture;
import com.pimvanleeuwen.the_harry_list_backend.altcha.AltchaService;
import com.pimvanleeuwen.the_harry_list_backend.config.SecurityConfig;
import com.pimvanleeuwen.the_harry_list_backend.dto.PublicReservationRequest;
import com.pimvanleeuwen.the_harry_list_backend.service.AdminUserService;
import com.pimvanleeuwen.the_harry_list_backend.dto.Reservation;
import com.pimvanleeuwen.the_harry_list_backend.model.*;
import com.pimvanleeuwen.the_harry_list_backend.service.CreateReservationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Tests for PublicReservationController.
 * Verifies that public reservation submission works without authentication.
 */
@WebMvcTest(com.pimvanleeuwen.the_harry_list_backend.controller.open.PublicReservationController.class)
@Import(SecurityConfig.class)
class PublicReservationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AdminUserService adminUserService;

    @MockitoBean
    private CreateReservationService createReservationService;

    @MockitoBean
    private AltchaService altchaService;

    private ObjectMapper objectMapper;
    private PublicReservationRequest sampleRequest;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        objectMapper.registerModule(new JavaTimeModule());
        sampleRequest = createSampleRequest();

        // ALTCHA disabled by default so existing submit tests need no captcha payload.
        when(altchaService.verify(any())).thenReturn(true);
        when(altchaService.isEnabled()).thenReturn(false);
    }

    @Test
    void submitReservation_shouldWorkWithoutAuthentication() throws Exception {
        Reservation responseReservation = sampleRequest.toReservation();
        responseReservation.setId(1L);
        responseReservation.setConfirmationNumber("ABC123");
        when(createReservationService.create(any(Reservation.class))).thenReturn(responseReservation);

        mockMvc.perform(post("/api/public/reservations")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(sampleRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.confirmationNumber").value("ABC123"))
                .andExpect(jsonPath("$.eventTitle").value("Annual Borrel"))
                .andExpect(jsonPath("$.contactName").value("John Doe"))
                .andExpect(jsonPath("$.email").value("john@example.com"))
                .andExpect(jsonPath("$.message").exists());
    }

    @Test
    void submitReservation_shouldReturnConfirmationMessage() throws Exception {
        Reservation responseReservation = sampleRequest.toReservation();
        responseReservation.setId(42L);
        responseReservation.setConfirmationNumber("XYZ789");
        when(createReservationService.create(any(Reservation.class))).thenReturn(responseReservation);

        mockMvc.perform(post("/api/public/reservations")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(sampleRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.confirmationNumber").value("XYZ789"))
                .andExpect(jsonPath("$.message").value(
                    "Your reservation request has been submitted successfully. " +
                    "We will review your request and contact you at john@example.com soon."
                ));
    }

    @Test
    void submitReservation_shouldFailWhenAltchaVerificationFails() throws Exception {
        when(altchaService.verify(any())).thenReturn(false);

        try (LogCapture logs = LogCapture.start()) {
            mockMvc.perform(post("/api/public/reservations")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(sampleRequest)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.detail").value("Captcha verification failed. Please try again."));

            // The failed attempt is logged, but without the requester's email.
            assertFalse(logs.isEmpty());
            logs.assertNeverLogged("john@example.com", "John Doe");
        }
    }

    @Test
    void submitReservation_shouldSucceedWhenAltchaVerificationPasses() throws Exception {
        when(altchaService.verify(any())).thenReturn(true);

        Reservation responseReservation = sampleRequest.toReservation();
        responseReservation.setId(1L);
        responseReservation.setConfirmationNumber("ABC123");
        when(createReservationService.create(any(Reservation.class))).thenReturn(responseReservation);

        sampleRequest.setAltcha("valid-altcha-payload");

        mockMvc.perform(post("/api/public/reservations")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(sampleRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.confirmationNumber").value("ABC123"));
    }

    /** Distinct client address per call, so these validation tests never hit the rate limit. */
    private static final java.util.concurrent.atomic.AtomicInteger CLIENT = new java.util.concurrent.atomic.AtomicInteger();

    private org.springframework.test.web.servlet.ResultActions submit(PublicReservationRequest request) throws Exception {
        String clientIp = "203.0.113." + (CLIENT.incrementAndGet() % 250 + 1);
        return mockMvc.perform(post("/api/public/reservations")
                .with(r -> { r.setRemoteAddr(clientIp); return r; })
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)));
    }

    @Test
    void submitReservation_withoutAcceptedTerms_isRejected() throws Exception {
        // The terms carry the consent to process personal data; the form required them, the API did not.
        sampleRequest.setTermsAccepted(null);
        submit(sampleRequest)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("termsAccepted: You must accept the terms"));

        sampleRequest.setTermsAccepted(false);
        submit(sampleRequest)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("termsAccepted: You must accept the terms"));

        verify(createReservationService, never()).create(any());
    }

    @Test
    void submitReservation_invoiceWithoutType_isRejected() throws Exception {
        sampleRequest.setPaymentOption(PaymentOption.INVOICE);
        submit(sampleRequest)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("invoiceType: Please select an invoice type"))
                .andExpect(jsonPath("$.errors[0].field").value("invoiceType"))
                .andExpect(jsonPath("$.errors[0].message").value("Please select an invoice type"));
        verify(createReservationService, never()).create(any());
    }

    @Test
    void submitReservation_tueInvoiceWithoutCostCenter_isRejected() throws Exception {
        sampleRequest.setPaymentOption(PaymentOption.INVOICE);
        sampleRequest.setInvoiceType(InvoiceType.TUE);
        sampleRequest.setPurchaseOrderNumber("PO-67890");
        submit(sampleRequest)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("costCenter: Cost centre (kostenplaats) is required"));
    }

    @Test
    void submitReservation_tueInvoiceWithoutPoNumber_isRejected() throws Exception {
        sampleRequest.setPaymentOption(PaymentOption.INVOICE);
        sampleRequest.setInvoiceType(InvoiceType.TUE);
        sampleRequest.setCostCenter("12345");
        submit(sampleRequest)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("purchaseOrderNumber: PO number is required"));
        verify(createReservationService, never()).create(any());
    }

    @Test
    void submitReservation_externalInvoiceWithoutAddress_isRejected() throws Exception {
        sampleRequest.setPaymentOption(PaymentOption.INVOICE);
        sampleRequest.setInvoiceType(InvoiceType.EXTERNAL);
        sampleRequest.setInvoiceName("Acme B.V.");
        submit(sampleRequest)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("invoiceAddress: Address is required"));
    }

    @Test
    void submitReservation_tooLongText_isA400NotA500() throws Exception {
        // The database limits used to be checked only on save, which surfaced as a 500.
        sampleRequest.setEventTitle("x".repeat(256));
        submit(sampleRequest)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("eventTitle: Event title must not exceed 255 characters"));

        sampleRequest.setEventTitle("x".repeat(255));
        sampleRequest.setComments("x".repeat(5001));
        submit(sampleRequest)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("comments"));

        verify(createReservationService, never()).create(any());
    }

    @Test
    void submitReservation_completeInvoiceDetails_areAccepted() throws Exception {
        Reservation saved = sampleRequest.toReservation();
        saved.setId(2L);
        saved.setConfirmationNumber("INV123");
        when(createReservationService.create(any(Reservation.class))).thenReturn(saved);
        sampleRequest.setPaymentOption(PaymentOption.INVOICE);
        sampleRequest.setInvoiceType(InvoiceType.TUE);
        sampleRequest.setCostCenter("12345");
        sampleRequest.setPurchaseOrderNumber("PO-67890");

        submit(sampleRequest).andExpect(status().isCreated());
    }

    private PublicReservationRequest createSampleRequest() {
        return PublicReservationRequest.builder()
                .contactName("John Doe")
                .email("john@example.com")
                .phoneNumber("+31612345678")
                .organizationName("Test Association")
                .eventTitle("Annual Borrel")
                .description("Our yearly drinks event")
                .specialActivities(Set.of(SpecialActivity.GRADUATION))
                .expectedGuests(50)
                .eventDate(LocalDate.of(2026, 3, 15))
                .startTime(LocalTime.of(16, 0))
                .endTime(LocalTime.of(22, 0))
                .location(BarLocation.HUBBLE)
                .seatingArea(SeatingArea.INSIDE)
                .paymentOption(PaymentOption.INDIVIDUAL)
                .termsAccepted(true)
                .build();
    }
}
