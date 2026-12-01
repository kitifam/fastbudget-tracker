// ===================================================
// TransactionRules — shared filtering logic
// referenced by db.js, overview.jsx, reports.js, forecast.js
// ===================================================

window.TransactionRules = {
    isTransferLike(tx) {
        const cat = (tx.categories?.name) || '';
        return tx.type === 'transfer' || DB.isTransferCategory(cat);
    },

    isModifiedBalance(tx) {
        const cat = (tx.categories?.name) || '';
        return cat.startsWith('Modified Bal');
    },

    isHiddenFromSummary(tx) {
        const cat = (tx.categories?.name) || '';
        if (this.isModifiedBalance(tx)) return true;
        if (cat === 'Investment' || cat === 'Investment+' || cat === 'Investment-') return true;
        return false;
    },

    // Same as Fast Budget's Summary: only transfers and card payments are left out (unless showTransfers)
    filterVisible(transactions, showTransfers) {
        return (transactions || []).filter(tx => showTransfers || !this.isTransferLike(tx));
    },

    // Used by reports.js — always excludes transfers and non-financial entries
    filterFinancial(transactions) {
        return this.filterVisible(transactions, false);
    },
};
