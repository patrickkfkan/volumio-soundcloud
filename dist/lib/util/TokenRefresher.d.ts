export interface TokenStatus {
    expiresAt: number | null;
    nextRefreshAt: number | null;
    lastRefreshAt: number | null;
    error: {
        type: 'rejected' | 'temporary';
        message: string;
    } | null;
}
export default class TokenRefresher {
    #private;
    static getStatus(): TokenStatus;
    /** (Re)starts with the current config; call after credentials changed. */
    static start(): void;
    static stop(): void;
    /** Refreshes now. Resolves true on success. */
    static refresh(): Promise<boolean>;
}
//# sourceMappingURL=TokenRefresher.d.ts.map