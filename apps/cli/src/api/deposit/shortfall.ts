/**
 * How many units of each token the sender lacks to deposit the given amounts, summing the
 * amounts of a token that appears more than once.
 * @param balances the sender's balance of each token, by id
 * @returns the ids and amounts it lacks, in the order the ids first appear
 */
export const erc1155Shortfall = (
    tokenIds: readonly bigint[],
    amounts: readonly bigint[],
    balances: ReadonlyMap<bigint, bigint>,
): { tokenIds: bigint[]; amounts: bigint[] } => {
    const totals = new Map<bigint, bigint>();
    for (const [index, tokenId] of tokenIds.entries()) {
        totals.set(tokenId, (totals.get(tokenId) ?? 0n) + amounts[index]);
    }
    const shortfall = { tokenIds: [] as bigint[], amounts: [] as bigint[] };
    for (const [tokenId, total] of totals) {
        const balance = balances.get(tokenId) ?? 0n;
        if (balance < total) {
            shortfall.tokenIds.push(tokenId);
            shortfall.amounts.push(total - balance);
        }
    }
    return shortfall;
};
