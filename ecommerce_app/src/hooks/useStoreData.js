import { useEffect, useState } from "react";
import { categoryApi, checkoutApi } from "../api";

// Small module-level caches for data many components need (navbar, footer, home...),
// so it's fetched once per page load instead of once per component.
const makeShared = (loader, fallback) => {
  let cache;
  let promise;
  const subscribers = new Set();
  const load = (force = false) => {
    if (!promise || force) {
      promise = loader()
        .then((data) => { cache = data; subscribers.forEach((s) => s(data)); return data; })
        .catch(() => { promise = null; return cache ?? fallback; });
    }
    return promise;
  };
  const useShared = () => {
    const [data, setData] = useState(cache);
    useEffect(() => {
      subscribers.add(setData);
      if (cache === undefined) load();
      return () => subscribers.delete(setData);
    }, []);
    return { data: data ?? fallback, loading: data === undefined };
  };
  return { useShared, refresh: () => load(true) };
};

const categories = makeShared(categoryApi.list, []);
export const useCategories = categories.useShared;
export const refreshCategories = categories.refresh;

const checkoutConfig = makeShared(checkoutApi.config, { cardEnabled: false, codEnabled: true, shippingFee: 0, freeShippingThreshold: 0 });
export const useCheckoutConfig = checkoutConfig.useShared;
