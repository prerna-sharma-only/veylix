
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AuthPage from "./AuthPage";
import { apiRequest } from "../lib/api";

vi.mock("../lib/api", () => ({
  apiRequest: vi.fn(),
}));

const mockedApiRequest = vi.mocked(apiRequest);

describe("AuthPage", () => {
  const onAuthenticated = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("renders the login page correctly", () => {
    render(<AuthPage onAuthenticated={onAuthenticated} />);

    expect(
      screen.getByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();

    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: /sign in/i }),
    ).toBeInTheDocument();
  });

  it("switches from login to registration mode", async () => {
    const user = userEvent.setup();

    render(<AuthPage onAuthenticated={onAuthenticated} />);

    await user.click(
      screen.getByRole("button", { name: "Create account" }),
    );

    expect(
      screen.getByRole("heading", { name: "Create your account" }),
    ).toBeInTheDocument();

    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
  });

  it("toggles password visibility", async () => {
    const user = userEvent.setup();

    render(<AuthPage onAuthenticated={onAuthenticated} />);

    const passwordInput = screen.getByLabelText("Password");

    expect(passwordInput).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Show password" }));

    expect(passwordInput).toHaveAttribute("type", "text");

    expect(
      screen.getByRole("button", { name: "Hide password" }),
    ).toBeInTheDocument();
  });

  it("logs in successfully and stores the JWT token", async () => {
    const user = userEvent.setup();

    mockedApiRequest.mockResolvedValue({
      success: true,
      message: "Login successful",
      data: {
        id: "user-123",
        name: "Test User",
        email: "test@example.com",
        token: "test-jwt-token",
      },
    } as never);

    render(<AuthPage onAuthenticated={onAuthenticated} />);

    await user.type(
      screen.getByLabelText("Email address"),
      "test@example.com",
    );

    await user.type(
      screen.getByLabelText("Password"),
      "password123",
    );

    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockedApiRequest).toHaveBeenCalledWith(
        "/auth/login",
        expect.objectContaining({
          method: "POST",
        }),
      );
    });

    expect(localStorage.getItem("veylix_token")).toBe("test-jwt-token");

    expect(onAuthenticated).toHaveBeenCalledWith({
      id: "user-123",
      name: "Test User",
      email: "test@example.com",
    });
  });

  it("registers a new user successfully", async () => {
    const user = userEvent.setup();

    mockedApiRequest.mockResolvedValue({
      success: true,
      message: "User registered successfully",
      data: {
        id: "user-123",
        name: "Test User",
        email: "test@example.com",
      },
    } as never);

    render(<AuthPage onAuthenticated={onAuthenticated} />);

    await user.click(
      screen.getByRole("button", { name: "Create account" }),
    );

    await user.type(screen.getByLabelText("Full name"), "Test User");
    await user.type(
      screen.getByLabelText("Email address"),
      "test@example.com",
    );
    await user.type(
      screen.getByLabelText("Password"),
      "password123",
    );

    await user.click(
      screen.getByRole("button", { name: /create account/i }),
    );

    await waitFor(() => {
      expect(mockedApiRequest).toHaveBeenCalledWith(
        "/auth/register",
        expect.objectContaining({ method: "POST" }),
      );
    });

    expect(
      await screen.findByText("User registered successfully"),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();

    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it("displays an error when login fails", async () => {
    const user = userEvent.setup();

    mockedApiRequest.mockRejectedValueOnce(
      new Error("Invalid email or password"),
    );

    render(<AuthPage onAuthenticated={onAuthenticated} />);

    await user.type(
      screen.getByLabelText("Email address"),
      "wrong@example.com",
    );

    await user.type(
      screen.getByLabelText("Password"),
      "wrongpassword",
    );

    await user.click(
      screen.getByRole("button", { name: /sign in/i }),
    );

    expect(
      await screen.findByText("Invalid email or password"),
    ).toBeInTheDocument();

    expect(onAuthenticated).not.toHaveBeenCalled();
  });

});
