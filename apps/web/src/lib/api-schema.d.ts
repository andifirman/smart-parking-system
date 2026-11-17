export interface paths {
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
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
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
        /** Body_analyze_plate_api_anpr_post */
        Body_analyze_plate_api_anpr_post: {
            /** Image */
            image: string;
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
        /** OcrCandidate */
        OcrCandidate: {
            /** Confidence */
            confidence: number;
            /** Text */
            text: string;
            /** Variant */
            variant: string;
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
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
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
}
