
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

export type ValidatedEndpoint = {
  url: URL;
  address: string;
  family: number;
};

const isPublicAddress = (address: string): boolean => {
  try {
    const parsedAddress = ipaddr.process(address);
    return parsedAddress.range() === "unicast";
  } catch {
    return false;
  }
};

export const validateEndpoint = async (
  input: string,
): Promise<ValidatedEndpoint> => {
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    throw new Error("Invalid endpoint URL");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only HTTP and HTTPS endpoints are allowed");
  }

  if (url.username || url.password) {
    throw new Error("URLs containing credentials are not allowed");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "");

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  ) {
    throw new Error("Local and internal hostnames are not allowed");
  }

  let addresses: Array<{
    address: string;
    family: number;
  }>;

  const ipVersion = isIP(hostname);

  if (ipVersion) {
    addresses = [
      {
        address: hostname,
        family: ipVersion,
      },
    ];
  } else {
    try {
      addresses = await lookup(hostname, {
        all: true,
        verbatim: true,
      });
    } catch {
      throw new Error("Unable to resolve endpoint hostname");
    }
  }

  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => !isPublicAddress(address))
  ) {
    throw new Error(
      "Endpoint resolves to a private or reserved IP address",
    );
  }

  return {
    url,
    address: addresses[0].address,
    family: addresses[0].family,
  };
};
