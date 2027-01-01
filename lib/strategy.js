var passport = require('passport-strategy')
    , auth_hdr = require('./auth_header')
    , util = require('util')
    , assign = require('./helpers/assign.js');



/**
 * Strategy constructor
 *
 * @param options
 *          secretOrKey: String or buffer containing the secret or PEM-encoded public key. Required unless secretOrKeyProvider is provided.
 *          secretOrKeyProvider: callback in the format secretOrKeyProvider(request, rawJwtToken, done)`,
 *                               which should call done with a secret or PEM-encoded public key
 *                               (asymmetric) for the given undecoded jwt token string and  request
 *                               combination. done has the signature function done(err, secret).
 *                               REQUIRED unless `secretOrKey` is provided.
 *          jwtFromRequest: (REQUIRED) Function that accepts a request as the only parameter and returns the either JWT as a string or null
 *          issuer: If defined issuer will be verified against this value
 *          audience: If defined audience will be verified against this value
 *          algorithms: List of strings with the names of the allowed algorithms. For instance, ["HS256", "HS384"].
 *          ignoreExpiration: if true do not validate the expiration of the token.
 *          passReqToCallback: If true the verify callback will be called with args (request, jwt_payload, done_callback).
 * @param verify - Verify callback with args (jwt_payload, done_callback) if passReqToCallback is false,
 *                 (request, jwt_payload, done_callback) if true.
 */
function JwtStrategy(options, verify) {

    passport.Strategy.call(this);
    this.name = 'jwt';

    this._secretOrKeyProvider = options.secretOrKeyProvider;

    if (options.secretOrKey) {
        if (this._secretOrKeyProvider) {
          	throw new TypeError('JwtStrategy has been given both a secretOrKey and a secretOrKeyProvider');
        }
        this._secretOrKeyProvider = function (request, rawJwtToken, done) {
            done(null, options.secretOrKey)
        };
    }

    if (!this._secretOrKeyProvider) {
        throw new TypeError('JwtStrategy requires a secret or key');
    }

    this._verify = verify;
    if (!this._verify) {
        throw new TypeError('JwtStrategy requires a verify callback');
    }

    this._jwtFromRequest = options.jwtFromRequest;
    if (!this._jwtFromRequest) {
        throw new TypeError('JwtStrategy requires a function to retrieve jwt from requests (see option jwtFromRequest)');
    }

    this._passReqToCallback = options.passReqToCallback;
    var jsonWebTokenOptions = options.jsonWebTokenOptions || {};
    //for backwards compatibility, still allowing you to pass
    //audience / issuer / algorithms / ignoreExpiration
    //on the options.
    //ignoreExpiration is only supported on the options. Honoring it in
    //jsonWebTokenOptions, where it has always been ignored, could make
    //existing applications start accepting expired tokens.
    var verifOpts = assign({}, jsonWebTokenOptions, {
      ignoreExpiration: !!options.ignoreExpiration
    });
    //Only override when set, otherwise the check requested in
    //jsonWebTokenOptions would be silently disabled.
    ['audience', 'issuer', 'algorithms'].forEach(function(name) {
        if (options[name] !== undefined && options[name] !== null) {
            verifOpts[name] = options[name];
        }
    });
    this._verifOpts = verifOpts;

}
util.inherits(JwtStrategy, passport.Strategy);



/**
 * Allow for injection of JWT Verifier.
 *
 * This improves testability by allowing tests to cleanly isolate failures in the JWT Verification
 * process from failures in the passport related mechanics of authentication.
 *
 * Note that this should only be replaced in tests.
 */
JwtStrategy.JwtVerifier = require('./verify_jwt');



/**
 * If result is a promise, call onError with the reason should it reject.
 *
 * Only real promises are handled. Some libraries (e.g. mongoose) return lazy thenables which execute
 * a query each time then() is called, so calling it on an arbitrary returned value is not safe.
 */
function handleRejection(result, onError) {
    if (result instanceof Promise) {
        result.then(null, onError);
    }
}



/**
 * Authenticate request based on JWT obtained from header or post body
 */
JwtStrategy.prototype.authenticate = function(req, options) {
    var self = this;

    var token = self._jwtFromRequest(req);

    if (!token) {
        if (!options || options.failWithError !== false) {
            return self.fail(new Error("No auth token"));
        } else {
            return self.pass();
        }
    }

    // passport passes the error on to next(), where a falsy value means "no error" and would let the
    // request continue unauthenticated. Always report a truthy error.
    var errorFrom = function(source) {
        return function(err) {
            self.error(err || new Error(source + ' failed without providing an error'));
        };
    };
    var onVerifyError = errorFrom('verify callback');

    var providerResult = this._secretOrKeyProvider(req, token, function(secretOrKeyError, secretOrKey) {
        if (secretOrKeyError) {
            self.fail(secretOrKeyError)
        } else {
            // Verify the JWT
            JwtStrategy.JwtVerifier(token, secretOrKey, self._verifOpts, function(jwt_err, payload) {
                if (jwt_err) {
                    return self.fail(jwt_err);
                } else {
                    // Pass the parsed token to the user
                    var verified = function(err, user, info) {
                        if(err) {
                            return self.error(err);
                        } else if (!user) {
                            if (!options || options.failWithError !== false) {
                                return self.fail(info);
                            } else {
                                return self.pass();
                            }
                        } else {
                            return self.success(user, info);
                        }
                    };

                    try {
                        var verifyResult;
                        if (self._passReqToCallback) {
                            verifyResult = self._verify(req, payload, verified);
                        } else {
                            verifyResult = self._verify(payload, verified);
                        }
                        handleRejection(verifyResult, onVerifyError);
                    } catch(ex) {
                        onVerifyError(ex);
                    }
                }
            });
        }
    });
    handleRejection(providerResult, errorFrom('secretOrKeyProvider'));
};



/**
 * Export the Jwt Strategy
 */
 module.exports = JwtStrategy;
