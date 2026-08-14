import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  NotificationPopover,
  type Notification,
} from "@/components/popovers/NotificationPopover";

const mockNotifications: Notification[] = [
  {
    id: "1",
    title: "App deployed",
    message: "OpenCap was successfully deployed.",
    timestamp: "2 minutes ago",
    read: false,
  },
  {
    id: "2",
    title: "Credits added",
    message: "Daily credits have been refreshed.",
    timestamp: "1 hour ago",
    read: true,
  },
  {
    id: "3",
    title: "Update available",
    message: "A new version of Postiz is available.",
    timestamp: "3 hours ago",
    read: true,
  },
];

describe("NotificationPopover", () => {
  it("renders nothing when isOpen is false", () => {
    const { container } = render(
      <NotificationPopover
        isOpen={false}
        onClose={() => {}}
        notifications={mockNotifications}
      />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("renders the popover when isOpen is true", () => {
    render(
      <NotificationPopover
        isOpen={true}
        onClose={() => {}}
        notifications={mockNotifications}
      />,
    );
    expect(screen.getByText("Notifications")).toBeInTheDocument();
  });

  it("shows empty state when no notifications exist", () => {
    render(
      <NotificationPopover
        isOpen={true}
        onClose={() => {}}
        notifications={[]}
      />,
    );
    expect(screen.getByText("No notifications yet.")).toBeInTheDocument();
  });

  it("renders all notifications in the list", () => {
    render(
      <NotificationPopover
        isOpen={true}
        onClose={() => {}}
        notifications={mockNotifications}
      />,
    );
    expect(screen.getByText("App deployed")).toBeInTheDocument();
    expect(screen.getByText("Credits added")).toBeInTheDocument();
    expect(screen.getByText("Update available")).toBeInTheDocument();
  });

  it("renders notification title, message, and timestamp", () => {
    render(
      <NotificationPopover
        isOpen={true}
        onClose={() => {}}
        notifications={[mockNotifications[0]]}
      />,
    );
    expect(screen.getByText("App deployed")).toBeInTheDocument();
    expect(
      screen.getByText("OpenCap was successfully deployed."),
    ).toBeInTheDocument();
    expect(screen.getByText("2 minutes ago")).toBeInTheDocument();
  });

  it("applies unread styling to unread notifications", () => {
    render(
      <NotificationPopover
        isOpen={true}
        onClose={() => {}}
        notifications={mockNotifications}
      />,
    );
    const unreadItem = screen.getByText("App deployed").closest("li");
    expect(unreadItem?.className).toContain("border-l-accent");
    expect(unreadItem?.className).toContain("bg-accent/5");
  });

  it("does not apply unread styling to read notifications", () => {
    render(
      <NotificationPopover
        isOpen={true}
        onClose={() => {}}
        notifications={mockNotifications}
      />,
    );
    const readItem = screen.getByText("Credits added").closest("li");
    expect(readItem?.className).not.toContain("border-l-accent");
    expect(readItem?.className).not.toContain("bg-accent/5");
  });

  it("calls onClose when clicking outside the popover", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <div>
        <div data-testid="outside">Outside</div>
        <NotificationPopover
          isOpen={true}
          onClose={onClose}
          notifications={mockNotifications}
        />
      </div>,
    );

    await user.click(screen.getByTestId("outside"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not call onClose when clicking inside the popover", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <NotificationPopover
        isOpen={true}
        onClose={onClose}
        notifications={mockNotifications}
      />,
    );

    await user.click(screen.getByText("Notifications"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("applies border-b to all items except the last one", () => {
    render(
      <NotificationPopover
        isOpen={true}
        onClose={() => {}}
        notifications={mockNotifications}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items[0].className).toContain("border-b");
    expect(items[1].className).toContain("border-b");
    expect(items[2].className).not.toContain("border-b");
  });
});
