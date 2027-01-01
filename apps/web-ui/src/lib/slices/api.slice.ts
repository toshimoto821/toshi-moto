import {
  createApi,
  fetchBaseQuery,
  BaseQueryFn,
  FetchArgs,
  FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react";
import { isAnyOf } from "@reduxjs/toolkit";
import { selectBaseApiUrl, selectBaseNodeUrl } from "./config.slice";
import type { RootState } from "../store";
import { ONE_HUNDRED_MILLION } from "../utils";
import type {
  AddressArgs,
  AddressResponse,
  CirculatingSupplyResponse,
  PriceResponse,
  PriceHistoryResponse,
  PriceHistoricArgs,
  TransactionsResponse,
  PriceHistoryDiffResponse,
  ConfigResponse,
  PushSubscription,
  GenericResponse,
} from "./api.slice.types";

export const dynamicBaseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const state = api.getState() as RootState;
  const endpoint = api.endpoint;
  let baseUrl = "";
  if (
    endpoint === "getAddress" ||
    endpoint === "getTransactions" ||
    endpoint === "getCirculatingSupply" ||
    endpoint === "testMempoolConnection"
  ) {
    baseUrl = selectBaseNodeUrl(state);
  } else {
    baseUrl = selectBaseApiUrl(state);
  }
  const baseQuery = fetchBaseQuery({ baseUrl });

  return baseQuery(args, api, extraOptions);
};

const HALVING_INTERVAL = 210_000;
const INITIAL_SUBSIDY_SATS = 50 * ONE_HUNDRED_MILLION;

// Supply is a pure function of block height: sum the block subsidy over
// every block from 0 to `height`, halving every 210,000 blocks.
export const getSupplyFromBlockHeight = (height: number) => {
  let sats = 0;
  let subsidy = INITIAL_SUBSIDY_SATS;
  let remaining = height + 1;
  while (remaining > 0 && subsidy > 0) {
    const blocks = Math.min(remaining, HALVING_INTERVAL);
    sats += blocks * subsidy;
    remaining -= blocks;
    subsidy = Math.floor(subsidy / 2);
  }
  return sats / ONE_HUNDRED_MILLION;
};

// the mempool host returns the tip height as plain text, e.g. "982620"
export const transformCirculatingSupply = (response: number | string) => {
  const height = Number(response);
  if (!Number.isInteger(height) || height < 0) {
    throw new Error(`invalid block height: ${response}`);
  }
  return getSupplyFromBlockHeight(height);
};

export const getPriceQuery = () => {
  const params = {
    ids: "bitcoin",
    vs_currencies: "usd",
    include_24hr_vol: "true",
    include_24hr_change: "true",
    include_last_updated_at: "true",
  };
  const queryString = new URLSearchParams(params).toString();
  return `/api/prices/simple?${queryString}`;
};

export const getCirculatingSupplyQuery = () => "/api/blocks/tip/height";

export const getAddressQuery = (args: AddressArgs) => {
  return `/api/address/${args.address}`;
};

export const getTransactionQuery = ({ address }: AddressArgs) =>
  `/api/address/${address}/txs`;

export const apiSlice = createApi({
  reducerPath: "api",
  baseQuery: dynamicBaseQuery,
  endpoints: (builder) => ({
    getDataImported: builder.query<{ status: boolean }, { tryCount?: number }>({
      query: ({ tryCount = 0 }) =>
        `/api/prices/data-imported?tryCount=${tryCount}`,
    }),
    getAddress: builder.query<AddressResponse, AddressArgs>({
      query: getAddressQuery,
    }),
    getTransactions: builder.query<
      TransactionsResponse,
      { address: string; walletId: string; queueId?: string }
    >({
      query: getTransactionQuery,
    }),
    getCirculatingSupply: builder.query<
      CirculatingSupplyResponse,
      { queueId?: string } | void
    >({
      query: getCirculatingSupplyQuery,
      transformResponse: transformCirculatingSupply,
    }),
    getPrice: builder.query<PriceResponse, { queueId?: string } | void>({
      query: getPriceQuery,
    }),
    getHistoricPrice: builder.query<PriceHistoryResponse, PriceHistoricArgs>({
      query: (args) => {
        const { from, to, groupBy, currency = "usd" } = args;
        let range = "";
        if (args.range) {
          range = args.range;
        }
        return `/api/prices/kline?vs_currency=${currency}&from=${from}&to=${to}&group_by=${groupBy}&range=${range}`;
      },
      transformResponse: (response: PriceHistoryResponse) => {
        return {
          ...response,
          prices: response.prices.map((price) => {
            return {
              ...price,
              closeTime: new Date(price.closeTime).getTime(),
              openTime: new Date(price.openTime).getTime(),
            };
          }),
        };
      },
    }),
    getHistoricPriceDiff: builder.query<PriceHistoryDiffResponse, void>({
      query: () => "/api/prices/range/diff",
    }),
    getConfig: builder.query<ConfigResponse, void>({
      query: () => "/api/config/list",
    }),
    testMempoolConnection: builder.query<GenericResponse, void>({
      // checks to see if it can get a response for an address
      query: () => "/api/address/bc1qpc54dq6p0xfvy305hga42chpaa02tzj3ajtqel",
    }),
    testPush: builder.mutation<GenericResponse, PushSubscription>({
      query: (subscription) => ({
        url: "/api/device/push-test",
        method: "POST",
        body: subscription,
      }),
    }),
    savePushSubscription: builder.mutation<GenericResponse, PushSubscription>({
      query: (subscription) => ({
        url: "/api/device/subscribe",
        method: "POST",
        body: subscription,
      }),
    }),
    unsubscribePushSubscription: builder.mutation<
      GenericResponse,
      PushSubscription
    >({
      query: (subscription) => ({
        url: "/api/device/unsubscribe",
        method: "POST",
        body: subscription,
      }),
    }),
  }),
});

export const {
  useGetPriceQuery,
  useGetHistoricPriceQuery,
  useGetCirculatingSupplyQuery,
  useGetHistoricPriceDiffQuery,
  useGetConfigQuery,
  useSavePushSubscriptionMutation,
  useUnsubscribePushSubscriptionMutation,
  useTestPushMutation,
  useLazyTestMempoolConnectionQuery,
  useGetDataImportedQuery,
} = apiSlice;

export const {
  getAddress,
  getTransactions,
  getPrice,
  getCirculatingSupply,
  getHistoricPriceDiff,
  getHistoricPrice,
  getConfig,
  savePushSubscription,
  getDataImported,
} = apiSlice.endpoints;

//////////////////////////////////////
// actions
//////////////////////////////////////

export const API_REQUEST_FULFILLED = isAnyOf(
  getAddress.matchFulfilled,
  getTransactions.matchFulfilled,
  getPrice.matchFulfilled,
  getCirculatingSupply.matchFulfilled
);

export const API_REQUEST_REJECTED = isAnyOf(
  getAddress.matchRejected,
  getTransactions.matchRejected,
  getPrice.matchRejected,
  getCirculatingSupply.matchRejected
);

export const API_REQUEST_PENDING = isAnyOf(
  getAddress.matchPending,
  getTransactions.matchPending,
  getPrice.matchPending,
  getCirculatingSupply.matchPending
);

export const API_REQUEST_FULFILLED_REJECTED = isAnyOf(
  getAddress.matchFulfilled,
  getAddress.matchRejected,
  getTransactions.matchFulfilled,
  getTransactions.matchRejected,
  getPrice.matchFulfilled,
  getPrice.matchRejected,
  getCirculatingSupply.matchFulfilled,
  getCirculatingSupply.matchRejected
);
