declare module 'smpp' {
  interface ConnectOptions {
    url?: string;
    auto_enquire_link_period?: number;
    debug?: boolean;
  }

  interface Session {
    bind_transmitter(params: any, callback: (pdu: any) => void): void;
    bind_receiver(params: any, callback: (pdu: any) => void): void;
    bind_transceiver(params: any, callback: (pdu: any) => void): void;
    submit_sm(params: any, callback: (pdu: any) => void): void;
    unbind(callback?: (pdu: any) => void): void;
    close(): void;
    on(event: string, callback: (...args: any[]) => void): void;
  }

  function connect(options: ConnectOptions | string, callback?: () => void): Session;

  export default { connect };
}
