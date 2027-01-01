import { describe, expect, it } from "vitest";
import {
  getSupplyFromBlockHeight,
  transformCirculatingSupply,
} from "./api.slice";

describe("getSupplyFromBlockHeight", () => {
  it("counts the genesis block", () => {
    expect(getSupplyFromBlockHeight(0)).toBe(50);
  });

  it("halves the subsidy every 210,000 blocks", () => {
    expect(getSupplyFromBlockHeight(209_999)).toBe(10_500_000);
    expect(getSupplyFromBlockHeight(210_000)).toBe(10_500_025);
    expect(getSupplyFromBlockHeight(839_999)).toBe(19_687_500);
    expect(getSupplyFromBlockHeight(850_263)).toBe(19_719_575);
  });

  it("never exceeds 21 million", () => {
    const supply = getSupplyFromBlockHeight(10_000_000);
    expect(supply).toBeLessThan(21_000_000);
    expect(supply).toBeGreaterThan(20_999_999);
  });
});

describe("transformCirculatingSupply", () => {
  it("accepts the plain text height returned by mempool", () => {
    expect(transformCirculatingSupply("850263")).toBe(19_719_575);
    expect(transformCirculatingSupply(850263)).toBe(19_719_575);
  });

  it("rejects a response that is not a block height", () => {
    expect(() => transformCirculatingSupply("<html>")).toThrow();
  });
});
