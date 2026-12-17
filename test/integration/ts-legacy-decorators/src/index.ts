export const calls: string[] = []

function method(target: any, key: string, descriptor: PropertyDescriptor) {
  calls.push(`method ${typeof target} ${key} ${typeof descriptor}`)
}

function param(target: any, key: string | undefined, index: number) {
  calls.push(`param ${typeof target} ${index}`)
}

class Service {}

export class Controller {
  constructor(@param service: Service) {}

  @method
  handle() {}
}
