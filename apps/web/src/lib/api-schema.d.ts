export interface paths {
    "/api/admin/evidence-retention": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Policy */
        get: operations["get_policy_api_admin_evidence_retention_get"];
        /** Update Policy */
        put: operations["update_policy_api_admin_evidence_retention_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/invitations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Invitations */
        get: operations["list_invitations_api_admin_invitations_get"];
        put?: never;
        /** Invite */
        post: operations["invite_api_admin_invitations_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/invitations/{invitation_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Revoke Invitation */
        delete: operations["revoke_invitation_api_admin_invitations__invitation_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Users */
        get: operations["list_users_api_admin_users_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users/{user_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update User */
        patch: operations["update_user_api_admin_users__user_id__patch"];
        trace?: never;
    };
    "/api/admin/users/{user_id}/reset-link": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reset Link */
        post: operations["reset_link_api_admin_users__user_id__reset_link_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/anpr": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Analyze Plate */
        post: operations["analyze_plate_api_anpr_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/accept-invitation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Accept Invitation */
        post: operations["accept_invitation_api_auth_accept_invitation_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/invitation-preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Preview Invitation */
        post: operations["preview_invitation_api_auth_invitation_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Login */
        post: operations["login_api_auth_login_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Logout */
        post: operations["logout_api_auth_logout_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Change Password */
        post: operations["change_password_api_auth_password_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/reset-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reset Password */
        post: operations["reset_password_api_auth_reset_password_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/reset-preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Preview Reset */
        post: operations["preview_reset_api_auth_reset_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Session */
        get: operations["get_session_api_auth_session_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/memberships": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Memberships */
        get: operations["list_memberships_api_memberships_get"];
        put?: never;
        /** Enroll */
        post: operations["enroll_api_memberships_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/memberships/lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lookup Plate */
        get: operations["lookup_plate_api_memberships_lookup_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/memberships/{member_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Membership Details */
        get: operations["membership_details_api_memberships__member_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/memberships/{member_id}/changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Status History */
        get: operations["status_history_api_memberships__member_id__changes_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/memberships/{member_id}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Payment History */
        get: operations["payment_history_api_memberships__member_id__payments_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/memberships/{member_id}/renew": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Renew */
        post: operations["renew_api_memberships__member_id__renew_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/memberships/{member_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Status Change */
        patch: operations["status_change_api_memberships__member_id__status_patch"];
        trace?: never;
    };
    "/api/operations/cash-review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Check Cash Review */
        get: operations["check_cash_review_api_operations_cash_review_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/capture": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Capture Vehicle */
        post: operations["capture_vehicle_api_operations__attempt_id__capture_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/checkout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm Checkout */
        post: operations["confirm_checkout_api_operations__attempt_id__checkout_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/checkout/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cancel Checkout */
        post: operations["cancel_checkout_api_operations__attempt_id__checkout_cancel_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/checkout/reconcile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reconcile Cash */
        post: operations["reconcile_cash_api_operations__attempt_id__checkout_reconcile_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/checkout/reserve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Start Collection */
        post: operations["start_collection_api_operations__attempt_id__checkout_reserve_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/checkout/settle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm Cash */
        post: operations["confirm_cash_api_operations__attempt_id__checkout_settle_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/entry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Admit Vehicle */
        post: operations["admit_vehicle_api_operations__attempt_id__entry_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/exit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Check Exit */
        post: operations["check_exit_api_operations__attempt_id__exit_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Verify Vehicle */
        post: operations["verify_vehicle_api_operations__attempt_id__review_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/operations/{attempt_id}/simulate-departure": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Record Departure */
        post: operations["record_departure_api_operations__attempt_id__simulate_departure_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/pricing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Rates */
        get: operations["list_rates_api_pricing_get"];
        put?: never;
        /** Create Rate */
        post: operations["create_rate_api_pricing_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/pricing/default": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Default Rate */
        get: operations["default_rate_api_pricing_default_get"];
        /** Select Default */
        put: operations["select_default_api_pricing_default_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/pricing/membership": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Membership Settings */
        get: operations["membership_settings_api_pricing_membership_get"];
        /** Update Membership Settings */
        put: operations["update_membership_settings_api_pricing_membership_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/pricing/membership/changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Membership Changes */
        get: operations["membership_changes_api_pricing_membership_changes_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/pricing/{rate_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Update Rate */
        put: operations["update_rate_api_pricing__rate_id__put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/pricing/{rate_id}/changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Rate Changes */
        get: operations["rate_changes_api_pricing__rate_id__changes_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/reviews/{scope}/{subject_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Review Detail */
        get: operations["review_detail_api_reviews__scope___subject_id__get"];
        put?: never;
        /** Decide */
        post: operations["decide_api_reviews__scope___subject_id__post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/reviews/{scope}/{subject_id}/images/{attempt_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Review Images */
        get: operations["review_images_api_reviews__scope___subject_id__images__attempt_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sensor/simulate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Simulate Sensor */
        post: operations["simulate_sensor_api_sensor_simulate_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/sensor/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Sensor Status */
        get: operations["sensor_status_api_sensor_status_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/vehicles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Vehicles */
        get: operations["list_vehicles_api_vehicles_get"];
        put?: never;
        /** Create Vehicle */
        post: operations["create_vehicle_api_vehicles_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/vehicles/{vehicle_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Vehicle */
        get: operations["get_vehicle_api_vehicles__vehicle_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit Vehicle */
        patch: operations["edit_vehicle_api_vehicles__vehicle_id__patch"];
        trace?: never;
    };
    "/api/vehicles/{vehicle_id}/changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Vehicle Changes */
        get: operations["vehicle_changes_api_vehicles__vehicle_id__changes_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/visits": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Visits */
        get: operations["list_visits_api_visits_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/visits/{visit_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Visit */
        get: operations["get_visit_api_visits__visit_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/visits/{visit_id}/simulate-entry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Simulate Entry */
        post: operations["simulate_entry_api_visits__visit_id__simulate_entry_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Health */
        get: operations["health_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health/live": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Liveness */
        get: operations["liveness_health_live_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** AcceptInvitation */
        AcceptInvitation: {
            /** Display Name */
            display_name: string;
            /** Password */
            password: string;
            /** Token */
            token: string;
        };
        /** AnprResult */
        AnprResult: {
            /** Annotated Image Base64 */
            annotated_image_base64: string;
            /** Detection Count */
            detection_count: number;
            /** Detections */
            detections: components["schemas"]["Detection"][];
            devices: components["schemas"]["Devices"];
            /** Image Height */
            image_height: number;
            /** Image Width */
            image_width: number;
            /** Processing Ms */
            processing_ms: number;
        };
        /** AttemptPublic */
        AttemptPublic: {
            /**
             * Direction
             * @enum {string}
             */
            direction: "entry" | "exit";
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Lane */
            lane: string;
            /** Plate */
            plate: string | null;
            /** Reads */
            reads: components["schemas"]["PlateRead"][][];
            /** Source */
            source: ("ANPR" | "CORRECTED" | "MANUAL") | null;
            /**
             * Status
             * @enum {string}
             */
            status: "RETRY" | "REVIEW" | "READY" | "VERIFIED" | "DENIED" | "HELD";
        };
        /** Body_analyze_plate_api_anpr_post */
        Body_analyze_plate_api_anpr_post: {
            /** Image */
            image: string;
        };
        /** Body_capture_vehicle_api_operations__attempt_id__capture_post */
        Body_capture_vehicle_api_operations__attempt_id__capture_post: {
            /** Image */
            image: string;
        };
        /** CancelCheckoutRequest */
        CancelCheckoutRequest: {
            /**
             * Checkout Id
             * Format: uuid
             */
            checkout_id: string;
            /**
             * Direction
             * @constant
             */
            direction: "exit";
            /** Expected Version */
            expected_version: number;
            /**
             * Lane
             * @constant
             */
            lane: "exit-1";
            /** Plate */
            plate: string;
            /** Reason */
            reason: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /** Unpaid Confirmed */
            unpaid_confirmed: boolean;
            /**
             * Visit Id
             * Format: uuid
             */
            visit_id: string;
        };
        /** CaptureResult */
        CaptureResult: {
            attempt: components["schemas"]["AttemptPublic"];
            result: components["schemas"]["AnprResult"];
            /** Storage Warning */
            storage_warning?: string | null;
        };
        /** CashConfirmation */
        CashConfirmation: {
            /** Amount Rupiah */
            amount_rupiah: number;
            /** Cash Received */
            cash_received: boolean;
            /**
             * Checkout Id
             * Format: uuid
             */
            checkout_id: string;
            /**
             * Direction
             * @constant
             */
            direction: "exit";
            /** Expected Version */
            expected_version: number;
            /**
             * Lane
             * @constant
             */
            lane: "exit-1";
            /** Plate */
            plate: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /**
             * Visit Id
             * Format: uuid
             */
            visit_id: string;
        };
        /** CashReconciliation */
        CashReconciliation: {
            /** Amount Rupiah */
            amount_rupiah: number;
            /** Cash Received */
            cash_received: boolean;
            /**
             * Checkout Id
             * Format: uuid
             */
            checkout_id: string;
            /**
             * Direction
             * @constant
             */
            direction: "exit";
            /** Expected Version */
            expected_version: number;
            /**
             * Lane
             * @constant
             */
            lane: "exit-1";
            /** Plate */
            plate: string;
            /** Reason */
            reason: string;
            /**
             * Visit Id
             * Format: uuid
             */
            visit_id: string;
        };
        /** CashRequest */
        CashRequest: {
            /** Amount Rupiah */
            amount_rupiah: number;
            /**
             * Checkout Id
             * Format: uuid
             */
            checkout_id: string;
            /**
             * Direction
             * @constant
             */
            direction: "exit";
            /** Expected Version */
            expected_version: number;
            /**
             * Lane
             * @constant
             */
            lane: "exit-1";
            /** Plate */
            plate: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /**
             * Visit Id
             * Format: uuid
             */
            visit_id: string;
        };
        /** CashReview */
        CashReview: {
            /**
             * Status
             * @enum {string}
             */
            status: "clear" | "reserved" | "reported" | "settled" | "cancelled";
        };
        /** ChangePassword */
        ChangePassword: {
            /** Current Password */
            current_password: string;
            /** Password */
            password: string;
        };
        /** CheckoutPublic */
        CheckoutPublic: {
            /** Billable Microseconds */
            billable_microseconds: number;
            /**
             * Confirmed At
             * Format: date-time
             */
            confirmed_at: string;
            /** Discount Rupiah */
            discount_rupiah: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Payable Rupiah */
            payable_rupiah: number;
            /** Regular Rupiah */
            regular_rupiah: number;
            /**
             * Visit Id
             * Format: uuid
             */
            visit_id: string;
        };
        /** CheckoutRequest */
        CheckoutRequest: {
            /** Checkout Id */
            checkout_id?: string | null;
            /**
             * Direction
             * @constant
             */
            direction: "exit";
            /** Expected Version */
            expected_version: number;
            /**
             * Lane
             * @constant
             */
            lane: "exit-1";
            /** Plate */
            plate: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /**
             * Visit Id
             * Format: uuid
             */
            visit_id: string;
        };
        /** CheckoutResult */
        CheckoutResult: {
            checkout: components["schemas"]["CheckoutPublic"];
            /**
             * Opening Authorized
             * @default false
             */
            opening_authorized: boolean;
            receipt?: components["schemas"]["ParkingReceipt"] | null;
            /**
             * State
             * @enum {string}
             */
            state: "CHECKOUT_PENDING" | "ACTIVE" | "AWAITING_DEPARTURE";
            /** Version */
            version: number;
        };
        /** DefaultRateInput */
        DefaultRateInput: {
            /** Expected Default Id */
            expected_default_id: string | null;
            /** Expected Version */
            expected_version: number;
            /**
             * Rate Id
             * Format: uuid
             */
            rate_id: string;
        };
        /** DepartureSimulation */
        DepartureSimulation: {
            /**
             * Direction
             * @constant
             */
            direction: "exit";
            /** Expected Version */
            expected_version: number;
            /**
             * Lane
             * @constant
             */
            lane: "exit-1";
            /**
             * Outcome
             * @enum {string}
             */
            outcome: "opened" | "fault" | "timeout" | "passed";
            /** Plate */
            plate: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /**
             * Settlement Id
             * Format: uuid
             */
            settlement_id: string;
            /** Verified Position */
            verified_position?: ("same_vehicle_waiting" | "departed") | null;
            /**
             * Visit Id
             * Format: uuid
             */
            visit_id: string;
        };
        /** Detection */
        Detection: {
            /** Bounding Box */
            bounding_box: [
                number,
                number,
                number,
                number
            ];
            /** Crop Image Base64 */
            crop_image_base64: string;
            /** Detection Confidence */
            detection_confidence: number;
            /**
             * Geometry Method
             * @enum {string}
             */
            geometry_method: "bounding_box" | "segmentation_rectified";
            /** Index */
            index: number;
            /** Ocr Candidates */
            ocr_candidates: components["schemas"]["OcrCandidate"][];
            /** Ocr Confidence */
            ocr_confidence: number;
            /** Ocr Latency Ms */
            ocr_latency_ms: number;
            /** Ocr Variant */
            ocr_variant: string;
            /** Plate Text */
            plate_text: string;
            /**
             * Status
             * @enum {string}
             */
            status: "ACCEPT" | "REVIEW" | "REJECT";
        };
        /** Devices */
        Devices: {
            /** Detector */
            detector: string;
            /** Recognizer */
            recognizer: string;
        };
        /** EntryBenefit */
        EntryBenefit: {
            /**
             * Benefit Type
             * @enum {string}
             */
            benefit_type: "free" | "fixed" | "percentage";
            /** Benefit Value */
            benefit_value?: number | null;
            /** Version */
            version: number;
        };
        /** EntryMembership */
        EntryMembership: {
            /** Eligible */
            eligible: boolean;
            /**
             * Expires On
             * Format: date
             */
            expires_on: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Start Date
             * Format: date
             */
            start_date: string;
            /** Suspended */
            suspended: boolean;
            /** Version */
            version: number;
        };
        /** EntryRate */
        EntryRate: {
            /** Amount Rupiah */
            amount_rupiah: number;
            /** Duration Unit */
            duration_unit?: ("minutes" | "hours") | null;
            /** Duration Value */
            duration_value?: number | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /**
             * Pricing Type
             * @enum {string}
             */
            pricing_type: "flat" | "duration";
            /** Version */
            version: number;
        };
        /** EntryRequest */
        EntryRequest: {
            /**
             * Direction
             * @constant
             */
            direction: "entry";
            /**
             * Lane
             * @constant
             */
            lane: "entry-1";
            /** Plate */
            plate: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
        };
        /** EntryResult */
        EntryResult: {
            /**
             * Attempt Id
             * Format: uuid
             */
            attempt_id: string;
            /**
             * Direction
             * @constant
             */
            direction: "entry";
            /**
             * Entry Pricing
             * @enum {string}
             */
            entry_pricing: "regular" | "member";
            /**
             * Lane
             * @constant
             */
            lane: "entry-1";
            /** Opening Authorized */
            opening_authorized: boolean;
            /** Plate */
            plate: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /** Simulation Enabled */
            simulation_enabled: boolean;
            /**
             * State
             * @constant
             */
            state: "PENDING_ENTRY";
            /** Version */
            version: number;
            /**
             * Visit Id
             * Format: uuid
             */
            visit_id: string;
        };
        /** EntrySimulation */
        EntrySimulation: {
            /** Expected Version */
            expected_version: number;
            /**
             * Outcome
             * @enum {string}
             */
            outcome: "passed" | "reversed" | "timeout";
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
        };
        /** EntrySnapshot */
        EntrySnapshot: {
            benefit: components["schemas"]["EntryBenefit"] | null;
            membership: components["schemas"]["EntryMembership"] | null;
            rate: components["schemas"]["EntryRate"];
            /** Registered Vehicle Id */
            registered_vehicle_id: string | null;
        };
        /** EvidenceImages */
        EvidenceImages: {
            /** Crops Base64 */
            crops_base64: string[];
            /**
             * Media Type
             * @enum {string}
             */
            media_type: "image/jpeg" | "image/png" | "image/webp" | "image/bmp";
            /** Vehicle Base64 */
            vehicle_base64: string;
        };
        /** EvidencePreview */
        EvidencePreview: {
            /** Captured At */
            captured_at: string | null;
            /**
             * Direction
             * @enum {string}
             */
            direction: "entry" | "exit";
            /** Expired At */
            expired_at: string | null;
            /** Frame */
            frame: number | null;
            images: components["schemas"]["EvidenceImages"] | null;
            /** Missing Reason */
            missing_reason: string | null;
            /** Plate */
            plate: string | null;
            /** Reads */
            reads: components["schemas"]["PlateRead"][];
            /** Source */
            source: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "MISSING" | "EXPIRED";
        };
        /** ExitEvent */
        ExitEvent: {
            /**
             * Command
             * @enum {string}
             */
            command: "confirm_checkout" | "settle_checkout" | "exit_opened" | "exit_fault" | "exit_timeout";
            /**
             * Occurred At
             * Format: date-time
             */
            occurred_at: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
        };
        /** ExitRequest */
        ExitRequest: {
            /**
             * Direction
             * @constant
             */
            direction: "exit";
            /**
             * Lane
             * @constant
             */
            lane: "exit-1";
            /** Plate */
            plate: string;
        };
        /** ExitResult */
        ExitResult: {
            /**
             * Action
             * @enum {string}
             */
            action: "checkout" | "resume_checkout" | "verify_settlement" | "completed" | "recover_entry" | "unmatched" | "ambiguous" | "review_history";
            /**
             * Can Cancel
             * @default false
             */
            can_cancel: boolean;
            /** Cash Reference */
            cash_reference?: string | null;
            /** Cash Status */
            cash_status?: ("reserved" | "reported") | null;
            checkout?: components["schemas"]["CheckoutPublic"] | null;
            /** Customer Name */
            customer_name?: string | null;
            entry_attempt?: components["schemas"]["AttemptPublic"] | null;
            event?: components["schemas"]["ExitEvent"] | null;
            receipt?: components["schemas"]["ParkingReceipt"] | null;
            /** Registered Plate */
            registered_plate?: string | null;
            /**
             * Simulation Enabled
             * @default false
             */
            simulation_enabled: boolean;
            visit?: components["schemas"]["VisitPublic"] | null;
        };
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /** HealthDegraded */
        HealthDegraded: {
            /** Detail */
            detail: string;
            /**
             * Models Loaded
             * @constant
             */
            models_loaded: false;
            /**
             * Status
             * @constant
             */
            status: "degraded";
        };
        /** HealthReady */
        HealthReady: {
            devices: components["schemas"]["Devices"];
            /**
             * Models Loaded
             * @constant
             */
            models_loaded: true;
            sensor: components["schemas"]["SensorStatus"];
            /**
             * Status
             * @constant
             */
            status: "ok";
        };
        /** InvitationPreview */
        InvitationPreview: {
            /** Email */
            email: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /**
             * Role
             * @enum {string}
             */
            role: "admin" | "operator";
        };
        /** InvitationPublic */
        InvitationPublic: {
            /** Consumed At */
            consumed_at: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Email */
            email: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Revoked At */
            revoked_at: string | null;
            /**
             * Role
             * @enum {string}
             */
            role: "admin" | "operator";
        };
        /** InviteInput */
        InviteInput: {
            /**
             * Email
             * Format: email
             */
            email: string;
            /**
             * Role
             * @default operator
             * @enum {string}
             */
            role: "admin" | "operator";
        };
        /** LinkPublic */
        LinkPublic: {
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /** Url */
            url: string;
        };
        /** Liveness */
        Liveness: {
            /**
             * Status
             * @default ok
             * @constant
             */
            status: "ok";
        };
        /** LoginInput */
        LoginInput: {
            /**
             * Email
             * Format: email
             */
            email: string;
            /** Password */
            password: string;
        };
        /** MembershipBenefit */
        MembershipBenefit: {
            /**
             * Benefit Type
             * @enum {string}
             */
            benefit_type: "free" | "fixed" | "percentage";
            /** Benefit Value */
            benefit_value?: number | null;
        };
        /** MembershipConfigurationChangePublic */
        MembershipConfigurationChangePublic: {
            /**
             * Actor Id
             * Format: uuid
             */
            actor_id: string;
            /** Actor Name */
            actor_name: string;
            /**
             * Benefit Type
             * @enum {string}
             */
            benefit_type: "free" | "fixed" | "percentage";
            /** Benefit Value */
            benefit_value?: number | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Fee Rupiah */
            fee_rupiah: number;
            /** Validity Days */
            validity_days: number;
            /** Version */
            version: number;
        };
        /** MembershipConfigurationChanges */
        MembershipConfigurationChanges: {
            /** Items */
            items: components["schemas"]["MembershipConfigurationChangePublic"][];
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
            /** Total */
            total: number;
        };
        /** MembershipConfigurationPublic */
        MembershipConfigurationPublic: {
            /**
             * Benefit Type
             * @enum {string}
             */
            benefit_type: "free" | "fixed" | "percentage";
            /** Benefit Value */
            benefit_value?: number | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Fee Rupiah */
            fee_rupiah: number;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /**
             * Updated By
             * Format: uuid
             */
            updated_by: string;
            /** Validity Days */
            validity_days: number;
            /** Version */
            version: number;
        };
        /** MembershipConfigurationUpdate */
        MembershipConfigurationUpdate: {
            /**
             * Benefit Type
             * @enum {string}
             */
            benefit_type: "free" | "fixed" | "percentage";
            /** Benefit Value */
            benefit_value?: number | null;
            /** Expected Version */
            expected_version: number;
            /** Fee Rupiah */
            fee_rupiah: number;
            /** Validity Days */
            validity_days: number;
        };
        /** MembershipEnrollment */
        MembershipEnrollment: {
            /** Customer Name */
            customer_name: string;
            /** Expected Configuration Version */
            expected_configuration_version: number;
            /** Expected Vehicle Version */
            expected_vehicle_version: number | null;
            /** Payment Confirmed */
            payment_confirmed: boolean;
            /** Plate */
            plate: string;
            /**
             * Quote Date
             * Format: date
             */
            quote_date: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
        };
        /** MembershipLookup */
        MembershipLookup: {
            benefit: components["schemas"]["MembershipBenefit"] | null;
            configuration: components["schemas"]["MembershipConfigurationPublic"] | null;
            membership: components["schemas"]["MembershipPublic"] | null;
            /** Plate */
            plate: string;
            quote: components["schemas"]["MembershipQuote"] | null;
            /**
             * Server Date
             * Format: date
             */
            server_date: string;
            /** Unavailable Reason */
            unavailable_reason: string | null;
            vehicle: components["schemas"]["VehiclePublic"] | null;
        };
        /** MembershipPage */
        MembershipPage: {
            /** Items */
            items: components["schemas"]["MembershipPublic"][];
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
            /** Total */
            total: number;
        };
        /** MembershipPaymentPage */
        MembershipPaymentPage: {
            /** Items */
            items: components["schemas"]["MembershipPaymentPublic"][];
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
            /** Total */
            total: number;
        };
        /** MembershipPaymentPublic */
        MembershipPaymentPublic: {
            /**
             * Action
             * @enum {string}
             */
            action: "enrollment" | "renewal";
            /**
             * Actor Id
             * Format: uuid
             */
            actor_id: string;
            /** Actor Name */
            actor_name: string;
            /** Amount Rupiah */
            amount_rupiah: number;
            /**
             * Benefit Type
             * @enum {string}
             */
            benefit_type: "free" | "fixed" | "percentage";
            /** Benefit Value */
            benefit_value?: number | null;
            /** Configuration Version */
            configuration_version: number;
            /** Customer Name */
            customer_name: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Membership Id
             * Format: uuid
             */
            membership_id: string;
            /**
             * Method
             * @enum {string}
             */
            method: "cash" | "no_payment_required";
            /**
             * Paid At
             * Format: date-time
             */
            paid_at: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /** Plate */
            plate: string;
            /** Previous Expiry */
            previous_expiry: string | null;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /** Validity Days */
            validity_days: number;
        };
        /** MembershipPublic */
        MembershipPublic: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Eligible */
            eligible: boolean;
            /**
             * Expires On
             * Format: date
             */
            expires_on: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Start Date
             * Format: date
             */
            start_date: string;
            /**
             * Status
             * @enum {string}
             */
            status: "active" | "expired" | "suspended";
            /** Suspended */
            suspended: boolean;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            vehicle: components["schemas"]["VehiclePublic"];
            /** Version */
            version: number;
        };
        /** MembershipQuote */
        MembershipQuote: {
            /**
             * Membership Start
             * Format: date
             */
            membership_start: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
        };
        /** MembershipRenewal */
        MembershipRenewal: {
            /** Expected Configuration Version */
            expected_configuration_version: number;
            /** Expected Vehicle Version */
            expected_vehicle_version: number;
            /** Expected Version */
            expected_version: number;
            /** Payment Confirmed */
            payment_confirmed: boolean;
            /**
             * Quote Date
             * Format: date
             */
            quote_date: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
        };
        /** MembershipSettings */
        MembershipSettings: {
            configuration: components["schemas"]["MembershipConfigurationPublic"] | null;
        };
        /** MembershipStatusChangePublic */
        MembershipStatusChangePublic: {
            /**
             * Actor Id
             * Format: uuid
             */
            actor_id: string;
            /** Actor Name */
            actor_name: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Reason */
            reason: string | null;
            /** Suspended */
            suspended: boolean;
            /** Version */
            version: number;
        };
        /** MembershipStatusChanges */
        MembershipStatusChanges: {
            /** Items */
            items: components["schemas"]["MembershipStatusChangePublic"][];
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
            /** Total */
            total: number;
        };
        /** MembershipStatusInput */
        MembershipStatusInput: {
            /** Expected Version */
            expected_version: number;
            /** Reason */
            reason?: string | null;
            /** Suspended */
            suspended: boolean;
        };
        /** Message */
        Message: {
            /** Detail */
            detail: string;
        };
        /** OcrCandidate */
        OcrCandidate: {
            /** Confidence */
            confidence: number;
            /** Text */
            text: string;
            /** Variant */
            variant: string;
        };
        /** ParkingRateChangePage */
        ParkingRateChangePage: {
            /** Items */
            items: components["schemas"]["ParkingRateChangePublic"][];
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
            /** Total */
            total: number;
        };
        /** ParkingRateChangePublic */
        ParkingRateChangePublic: {
            /**
             * Action
             * @enum {string}
             */
            action: "created" | "updated" | "default_selected";
            /**
             * Actor Id
             * Format: uuid
             */
            actor_id: string;
            /** Actor Name */
            actor_name: string;
            /** Amount Rupiah */
            amount_rupiah: number;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Duration Unit */
            duration_unit?: ("minutes" | "hours") | null;
            /** Duration Value */
            duration_value?: number | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Previous Default Id */
            previous_default_id: string | null;
            /**
             * Pricing Type
             * @enum {string}
             */
            pricing_type: "flat" | "duration";
            /**
             * Rate Id
             * Format: uuid
             */
            rate_id: string;
            /** Version */
            version: number;
        };
        /** ParkingRateInput */
        ParkingRateInput: {
            /** Amount Rupiah */
            amount_rupiah: number;
            /** Duration Unit */
            duration_unit?: ("minutes" | "hours") | null;
            /** Duration Value */
            duration_value?: number | null;
            /** Name */
            name: string;
            /**
             * Pricing Type
             * @enum {string}
             */
            pricing_type: "flat" | "duration";
        };
        /** ParkingRatePage */
        ParkingRatePage: {
            default_rate: components["schemas"]["ParkingRatePublic"] | null;
            /** Items */
            items: components["schemas"]["ParkingRatePublic"][];
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
            /** Total */
            total: number;
        };
        /** ParkingRatePublic */
        ParkingRatePublic: {
            /** Amount Rupiah */
            amount_rupiah: number;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Duration Unit */
            duration_unit?: ("minutes" | "hours") | null;
            /** Duration Value */
            duration_value?: number | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Default */
            is_default: boolean;
            /** Name */
            name: string;
            /**
             * Pricing Type
             * @enum {string}
             */
            pricing_type: "flat" | "duration";
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /**
             * Updated By
             * Format: uuid
             */
            updated_by: string;
            /** Version */
            version: number;
        };
        /** ParkingRateUpdate */
        ParkingRateUpdate: {
            /** Amount Rupiah */
            amount_rupiah: number;
            /** Duration Unit */
            duration_unit?: ("minutes" | "hours") | null;
            /** Duration Value */
            duration_value?: number | null;
            /** Expected Version */
            expected_version: number;
            /** Name */
            name: string;
            /**
             * Pricing Type
             * @enum {string}
             */
            pricing_type: "flat" | "duration";
        };
        /** ParkingReceipt */
        ParkingReceipt: {
            /**
             * Actor Id
             * Format: uuid
             */
            actor_id: string;
            /** Actor Name */
            actor_name: string;
            /** Amount Rupiah */
            amount_rupiah: number;
            /**
             * Checkout Id
             * Format: uuid
             */
            checkout_id: string;
            /**
             * Method
             * @enum {string}
             */
            method: "CASH" | "NO_PAYMENT_REQUIRED";
            /** Plate */
            plate: string;
            /**
             * Request Id
             * Format: uuid
             */
            request_id: string;
            /**
             * Settled At
             * Format: date-time
             */
            settled_at: string;
            /**
             * Visit Id
             * Format: uuid
             */
            visit_id: string;
        };
        /** PlateRead */
        PlateRead: {
            /** Detection Confidence */
            detection_confidence: number;
            /** Ocr Confidence */
            ocr_confidence: number;
            /** Plate Text */
            plate_text: string;
            /**
             * Status
             * @enum {string}
             */
            status: "ACCEPT" | "REVIEW" | "REJECT";
        };
        /** PlateReview */
        PlateReview: {
            /**
             * Decision
             * @enum {string}
             */
            decision: "verified" | "unverifiable";
            /**
             * Direction
             * @enum {string}
             */
            direction: "entry" | "exit";
            /** Expected Reads */
            expected_reads: number;
            /** Plate */
            plate?: string | null;
        };
        /** ResetPassword */
        ResetPassword: {
            /** Password */
            password: string;
            /** Token */
            token: string;
        };
        /** ResetPreview */
        ResetPreview: {
            /** Email */
            email: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
        };
        /** RetentionPolicy */
        RetentionPolicy: {
            /** Days */
            days: number;
            /** Version */
            version: number;
        };
        /** ReviewDecision */
        ReviewDecision: {
            /**
             * Action
             * @enum {string}
             */
            action: "escalate" | "release" | "correct" | "recover" | "no_entry";
            /** Plate */
            plate?: string | null;
            /** Reason */
            reason: string;
            /** Revision */
            revision: string;
            /**
             * Verified
             * @default false
             */
            verified: boolean;
        };
        /** ReviewDetail */
        ReviewDetail: {
            /** Actions */
            actions: ("escalate" | "release" | "correct" | "recover" | "no_entry")[];
            attempt: components["schemas"]["AttemptPublic"] | null;
            /** Evidence */
            evidence: string;
            /**
             * Evidence Id
             * Format: uuid
             */
            evidence_id: string;
            /** Evidence Time */
            evidence_time: string | null;
            /** History */
            history: components["schemas"]["ReviewRecord"][];
            /** Photo Attempts */
            photo_attempts?: string[];
            /** Plate */
            plate: string | null;
            /** Revision */
            revision: string;
            saved_terms: components["schemas"]["EntrySnapshot"] | null;
            /** State */
            state: string;
        };
        /** ReviewRecord */
        ReviewRecord: {
            /** Actor Name */
            actor_name: string;
            /** After */
            after: string;
            /** Before */
            before: string;
            /**
             * Evidence Id
             * Format: uuid
             */
            evidence_id: string;
            /** Outcome */
            outcome: string;
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
        };
        /** ReviewResult */
        ReviewResult: {
            corrected?: components["schemas"]["AttemptPublic"] | null;
            record: components["schemas"]["ReviewRecord"];
        };
        /** SensorStatus */
        SensorStatus: {
            /** Connected */
            connected: boolean;
            /** Distance Cm */
            distance_cm: number | null;
            /** Enabled */
            enabled: boolean;
            /** Event Id */
            event_id: number;
            /** Last Error */
            last_error: string | null;
            /** Last Event */
            last_event: string;
            /** Last Seen At */
            last_seen_at: string | null;
            /** Port */
            port: string | null;
        };
        /** SessionPublic */
        SessionPublic: {
            /** Csrf Token */
            csrf_token: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            user: components["schemas"]["UserPublic"];
        };
        /** TokenInput */
        TokenInput: {
            /** Token */
            token: string;
        };
        /** UserPublic */
        UserPublic: {
            /** Active */
            active: boolean;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Display Name */
            display_name: string;
            /** Email */
            email: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Role
             * @enum {string}
             */
            role: "admin" | "operator";
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /** UserUpdate */
        UserUpdate: {
            /** Active */
            active: boolean;
            /**
             * Role
             * @enum {string}
             */
            role: "admin" | "operator";
        };
        /** ValidationError */
        ValidationError: {
            /** Context */
            ctx?: Record<string, never>;
            /** Input */
            input?: unknown;
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
        };
        /** VehicleChangePage */
        VehicleChangePage: {
            /** Items */
            items: components["schemas"]["VehicleChangePublic"][];
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
            /** Total */
            total: number;
        };
        /** VehicleChangePublic */
        VehicleChangePublic: {
            /**
             * Action
             * @enum {string}
             */
            action: "registered" | "updated";
            /**
             * Actor Id
             * Format: uuid
             */
            actor_id: string;
            /** Actor Name */
            actor_name: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** New Customer Name */
            new_customer_name: string | null;
            /** New Plate */
            new_plate: string;
            /** Old Customer Name */
            old_customer_name: string | null;
            /** Old Plate */
            old_plate: string | null;
            /** Reason */
            reason: string | null;
            /**
             * Vehicle Id
             * Format: uuid
             */
            vehicle_id: string;
        };
        /** VehicleInput */
        VehicleInput: {
            /** Customer Name */
            customer_name?: string | null;
            /** Plate */
            plate: string;
        };
        /** VehiclePage */
        VehiclePage: {
            /** Items */
            items: components["schemas"]["VehiclePublic"][];
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
            /** Total */
            total: number;
        };
        /** VehiclePublic */
        VehiclePublic: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Created By
             * Format: uuid
             */
            created_by: string;
            /** Customer Name */
            customer_name: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Plate */
            plate: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /**
             * Updated By
             * Format: uuid
             */
            updated_by: string;
            /** Version */
            version: number;
        };
        /** VehicleUpdate */
        VehicleUpdate: {
            /** Customer Name */
            customer_name?: string | null;
            /** Expected Version */
            expected_version: number;
            /** Plate */
            plate?: string | null;
            /** Reason */
            reason?: string | null;
        };
        /** VisitPublic */
        VisitPublic: {
            /** Actual Microseconds */
            actual_microseconds: number | null;
            /**
             * Attempt Id
             * Format: uuid
             */
            attempt_id: string;
            /** Departed At */
            departed_at: string | null;
            /** Entered At */
            entered_at: string | null;
            entry_review?: components["schemas"]["EntrySimulation"] | null;
            entry_snapshot: components["schemas"]["EntrySnapshot"] | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Lane */
            lane: string;
            /** Plate */
            plate: string;
            state: components["schemas"]["VisitState"];
            /** Vehicle Id */
            vehicle_id: string | null;
            /** Version */
            version: number;
        };
        /** VisitQueue */
        VisitQueue: {
            /** Has More */
            has_more: boolean;
            /** Inside */
            inside: number;
            /** Items */
            items: components["schemas"]["VisitSummary"][];
            /** Pending Entry */
            pending_entry: number;
        };
        /**
         * VisitState
         * @enum {string}
         */
        VisitState: "PENDING_ENTRY" | "ACTIVE" | "CHECKOUT_PENDING" | "AWAITING_DEPARTURE" | "COMPLETED" | "CANCELLED";
        /** VisitSummary */
        VisitSummary: {
            /** Amount Rupiah */
            amount_rupiah: number | null;
            /** Barrier Opened */
            barrier_opened: boolean;
            /** Departed At */
            departed_at: string | null;
            /** Entered At */
            entered_at: string | null;
            /** Entry Source */
            entry_source: string | null;
            /** Exit Source */
            exit_source: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue */
            issue: ("duplicate_entry" | "unmatched_exit" | "escalated" | "identity" | "history" | "entry_timeout" | "entry_observed" | "cash_reserved" | "cash_reported" | "exit_fault" | "exit_timeout") | null;
            /** Lane */
            lane: string;
            /** Plate */
            plate: string | null;
            /**
             * Scope
             * @enum {string}
             */
            scope: "visit" | "attempt";
            /** Settled At */
            settled_at: string | null;
            /** Settlement */
            settlement: ("CASH" | "NO_PAYMENT_REQUIRED") | null;
            /** State */
            state: components["schemas"]["VisitState"] | ("HELD" | "REVIEW" | "RETRY" | "VERIFIED" | "READY" | "REVIEWED");
            /** Updated At */
            updated_at: string | null;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    get_policy_api_admin_evidence_retention_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RetentionPolicy"];
                };
            };
        };
    };
    update_policy_api_admin_evidence_retention_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RetentionPolicy"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RetentionPolicy"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_invitations_api_admin_invitations_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitationPublic"][];
                };
            };
        };
    };
    invite_api_admin_invitations_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InviteInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    revoke_invitation_api_admin_invitations__invitation_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                invitation_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Message"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_users_api_admin_users_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserPublic"][];
                };
            };
        };
    };
    update_user_api_admin_users__user_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                user_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UserUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    reset_link_api_admin_users__user_id__reset_link_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                user_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    analyze_plate_api_anpr_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_analyze_plate_api_anpr_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnprResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    accept_invitation_api_auth_accept_invitation_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AcceptInvitation"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Message"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    preview_invitation_api_auth_invitation_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TokenInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitationPreview"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    login_api_auth_login_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    logout_api_auth_logout_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Message"];
                };
            };
        };
    };
    change_password_api_auth_password_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChangePassword"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Message"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    reset_password_api_auth_reset_password_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResetPassword"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Message"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    preview_reset_api_auth_reset_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TokenInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResetPreview"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_session_api_auth_session_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionPublic"];
                };
            };
        };
    };
    list_memberships_api_memberships_get: {
        parameters: {
            query?: {
                q?: string;
                status?: "all" | "active" | "expired" | "suspended";
                offset?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipPage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    enroll_api_memberships_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MembershipEnrollment"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipPaymentPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    lookup_plate_api_memberships_lookup_get: {
        parameters: {
            query: {
                plate: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipLookup"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    membership_details_api_memberships__member_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipLookup"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    status_history_api_memberships__member_id__changes_get: {
        parameters: {
            query?: {
                offset?: number;
                limit?: number;
            };
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipStatusChanges"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    payment_history_api_memberships__member_id__payments_get: {
        parameters: {
            query?: {
                from_date?: string | null;
                to_date?: string | null;
                offset?: number;
                limit?: number;
            };
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipPaymentPage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    renew_api_memberships__member_id__renew_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MembershipRenewal"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipPaymentPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    status_change_api_memberships__member_id__status_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MembershipStatusInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    check_cash_review_api_operations_cash_review_get: {
        parameters: {
            query?: {
                checkout_id?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CashReview"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    capture_vehicle_api_operations__attempt_id__capture_post: {
        parameters: {
            query: {
                direction: "entry" | "exit";
                expected_reads: number;
                same_vehicle?: boolean;
            };
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_capture_vehicle_api_operations__attempt_id__capture_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaptureResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    confirm_checkout_api_operations__attempt_id__checkout_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CheckoutRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckoutResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    cancel_checkout_api_operations__attempt_id__checkout_cancel_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CancelCheckoutRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckoutResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    reconcile_cash_api_operations__attempt_id__checkout_reconcile_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CashReconciliation"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckoutResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    start_collection_api_operations__attempt_id__checkout_reserve_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CashRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CashRequest"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    confirm_cash_api_operations__attempt_id__checkout_settle_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CashConfirmation"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckoutResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    admit_vehicle_api_operations__attempt_id__entry_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EntryRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EntryResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    check_exit_api_operations__attempt_id__exit_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExitRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExitResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    verify_vehicle_api_operations__attempt_id__review_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlateReview"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AttemptPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    record_departure_api_operations__attempt_id__simulate_departure_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DepartureSimulation"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExitResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_rates_api_pricing_get: {
        parameters: {
            query?: {
                offset?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ParkingRatePage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    create_rate_api_pricing_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ParkingRateInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ParkingRatePublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    default_rate_api_pricing_default_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ParkingRatePublic"];
                };
            };
        };
    };
    select_default_api_pricing_default_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DefaultRateInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ParkingRatePublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    membership_settings_api_pricing_membership_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipSettings"];
                };
            };
        };
    };
    update_membership_settings_api_pricing_membership_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MembershipConfigurationUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipConfigurationPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    membership_changes_api_pricing_membership_changes_get: {
        parameters: {
            query?: {
                offset?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipConfigurationChanges"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_rate_api_pricing__rate_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                rate_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ParkingRateUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ParkingRatePublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    rate_changes_api_pricing__rate_id__changes_get: {
        parameters: {
            query?: {
                offset?: number;
                limit?: number;
            };
            header?: never;
            path: {
                rate_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ParkingRateChangePage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    review_detail_api_reviews__scope___subject_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                scope: "attempt" | "visit";
                subject_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    decide_api_reviews__scope___subject_id__post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                scope: "attempt" | "visit";
                subject_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReviewDecision"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    review_images_api_reviews__scope___subject_id__images__attempt_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                scope: "attempt" | "visit";
                subject_id: string;
                attempt_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EvidencePreview"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    simulate_sensor_api_sensor_simulate_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SensorStatus"];
                };
            };
        };
    };
    sensor_status_api_sensor_status_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SensorStatus"];
                };
            };
        };
    };
    list_vehicles_api_vehicles_get: {
        parameters: {
            query?: {
                q?: string;
                offset?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VehiclePage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    create_vehicle_api_vehicles_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VehicleInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VehiclePublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_vehicle_api_vehicles__vehicle_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                vehicle_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VehiclePublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    edit_vehicle_api_vehicles__vehicle_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                vehicle_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VehicleUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VehiclePublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    vehicle_changes_api_vehicles__vehicle_id__changes_get: {
        parameters: {
            query?: {
                offset?: number;
                limit?: number;
            };
            header?: never;
            path: {
                vehicle_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VehicleChangePage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_visits_api_visits_get: {
        parameters: {
            query?: {
                view?: "open" | "pending" | "inside" | "checkout" | "departure" | "exceptions" | "reviewed" | "history";
                offset?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitQueue"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_visit_api_visits__visit_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                visit_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    simulate_entry_api_visits__visit_id__simulate_entry_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                visit_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EntrySimulation"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitPublic"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    health_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthReady"] | components["schemas"]["HealthDegraded"];
                };
            };
        };
    };
    liveness_health_live_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Liveness"];
                };
            };
        };
    };
}
